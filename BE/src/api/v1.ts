import express, { Router } from "express";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { resetToSamples } from "../db.js";
import {
  ApiError,
  changeStatus,
  createReport,
  getForStudent,
  getPhoto,
  listAll,
  listForStudent,
  markSame,
} from "../reports.js";

const app = Router();

// 사진(최대 10MB)을 base64 글자로 보내기 때문에 기본 한도(100kb)보다 크게 받는다
app.use(express.json({ limit: "15mb" }));

// ---------- 누가 보낸 요청인지 (로그인 대신 브라우저 쿠키) ----------
// 처음 온 브라우저에는 무작위 id를 쿠키로 준다. "내 신고"와 "나도 같은 문제예요"를 이 id로 구분한다.
const CLIENT_COOKIE = "fdm_client";
const CLIENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function readCookie(header: string | undefined, name: string) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() == name) return part.slice(index + 1).trim();
  }
  return null;
}

const clientId: RequestHandler = (req, res, next) => {
  let id = readCookie(req.headers.cookie, CLIENT_COOKIE);
  if (id == null || !CLIENT_ID_PATTERN.test(id)) {
    id = randomUUID();
    res.cookie(CLIENT_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 365 * 24 * 60 * 60 * 1000,
    });
  }
  res.locals.clientId = id;
  next();
};
app.use(clientId);

function client(res: express.Response): string {
  return res.locals.clientId as string;
}

// 주소의 :id를 숫자로. 숫자가 아니면 없는 신고로 본다.
function reportId(value: unknown) {
  const text = String(value);
  if (!/^[1-9][0-9]{0,9}$/.test(text) || Number(text) > 4294967295) {
    throw new ApiError(404, "신고를 찾을 수 없어요.");
  }
  return Number(text);
}

app.get("/", (req, res) => {
  res.send("ok");
});

// ---------- 학생 ----------

app.get("/reports", async (req, res) => {
  res.json(await listForStudent(client(res)));
});

app.post("/reports", async (req, res) => {
  res.status(201).json(await createReport(req.body, client(res)));
});

app.get("/reports/:id", async (req, res) => {
  res.json(await getForStudent(reportId(req.params.id), client(res)));
});

app.get("/reports/:id/photo", async (req, res) => {
  const photo = await getPhoto(reportId(req.params.id), client(res), false);
  res.set("Cache-Control", "private, max-age=3600").type(photo.contentType).send(photo.data);
});

app.post("/reports/:id/same", async (req, res) => {
  res.json(await markSame(reportId(req.params.id), client(res)));
});

// ---------- 사감 선생님 ----------
// /api/v1/admin/... 은 index.ts에서 관리자 비밀번호(ADMIN_PASSWORD)로 막는다.

app.get("/admin/reports", async (req, res) => {
  res.json(await listAll(client(res)));
});

app.get("/admin/reports/:id/photo", async (req, res) => {
  const photo = await getPhoto(reportId(req.params.id), client(res), true);
  res.set("Cache-Control", "private, max-age=3600").type(photo.contentType).send(photo.data);
});

app.patch("/admin/reports/:id/status", async (req, res) => {
  const body = (req.body ?? {}) as { status?: unknown };
  res.json(await changeStatus(reportId(req.params.id), body.status, client(res)));
});

// 시연 데이터 처음으로: 서버에 있는 모든 신고를 지우고 예시 신고만 남긴다
app.post("/admin/demo/reset", async (req, res) => {
  await resetToSamples();
  res.json({ ok: true });
});

// ---------- 없는 주소, 에러 ----------

app.use((req, res) => {
  res.status(404).json({ message: "없는 API예요." });
});

const onError: ErrorRequestHandler = (error, req, res, next) => {
  if (error instanceof ApiError) {
    res.status(error.status).json({ message: error.message });
    return;
  }
  // express.json()이 던지는 에러 (너무 큰 요청, 잘못된 JSON)
  if (error?.type == "entity.too.large") {
    res.status(413).json({ message: "사진이 너무 커요. 10MB 이하로 올려 주세요." });
    return;
  }
  if (error?.type == "entity.parse.failed") {
    res.status(400).json({ message: "요청 형식이 잘못됐어요." });
    return;
  }
  console.error(error);
  res.status(500).json({ message: "서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요." });
};
app.use(onError);

export { app as v1 };
