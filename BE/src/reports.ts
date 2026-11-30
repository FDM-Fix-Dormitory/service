import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { db } from "./db.js";

// API가 잘못된 요청을 받았을 때 던지는 에러. status는 HTTP 상태 코드다.
class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Status = "RECEIVED" | "REVIEWING" | "REPAIRING" | "COMPLETED";

// DB에는 영어 코드로, 화면에는 한국어로
const STATUS_LABEL: Record<Status, string> = {
  RECEIVED: "접수됨",
  REVIEWING: "확인 중",
  REPAIRING: "수리 중",
  COMPLETED: "완료",
};

function statusFromLabel(label: unknown): Status | null {
  for (const code of Object.keys(STATUS_LABEL) as Status[]) {
    if (STATUS_LABEL[code] == label) return code;
  }
  return null;
}

// 화면(FE)이 쓰는 신고 모양
type ReportView = {
  id: number;
  type: "public" | "room";
  title: string;
  place: string;
  room: string;
  facility: string;
  content: string;
  status: string;
  same: number;
  date: string; // "11월 3일" (한국 시간)
  createdAt: string; // ISO 시간, 정렬용
  mine: boolean;
  pressedSame: boolean;
  hasPhoto: boolean;
};

interface ReportRow extends RowDataPacket {
  id: number;
  reporter_id: string;
  scope: "COMMON" | "ROOM";
  title: string;
  place: string | null;
  room_number: string | null;
  facility: string;
  content: string;
  status: Status;
  same_count: number;
  created_at: Date;
  has_photo: number;
  pressed_same: number;
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });

function toView(row: ReportRow, clientId: string): ReportView {
  return {
    id: row.id,
    type: row.scope == "ROOM" ? "room" : "public",
    title: row.title,
    place: row.place ?? "",
    room: row.room_number ?? "",
    facility: row.facility,
    content: row.content,
    status: STATUS_LABEL[row.status],
    same: row.same_count,
    date: dateFormat.format(row.created_at),
    createdAt: row.created_at.toISOString(),
    mine: row.reporter_id == clientId,
    pressedSame: row.pressed_same == 1,
    hasPhoto: row.has_photo == 1,
  };
}

// 학생이 볼 수 있는 신고: 공용시설 신고 전부 + 내가 올린 개인 호실 신고
function canStudentSee(row: { scope: string; reporter_id: string }, clientId: string) {
  return row.scope == "COMMON" || row.reporter_id == clientId;
}

const SELECT_REPORT = `
  SELECT r.id, r.reporter_id, r.scope, r.title, r.place, r.room_number, r.facility, r.content,
         r.status, r.same_count, r.created_at,
         EXISTS (SELECT 1 FROM report_photos p WHERE p.report_id = r.id) AS has_photo,
         EXISTS (SELECT 1 FROM same_marks m WHERE m.report_id = r.id AND m.client_id = ?) AS pressed_same
  FROM reports r`;

async function findRow(id: number, clientId: string) {
  const [rows] = await db().query<ReportRow[]>(SELECT_REPORT + " WHERE r.id = ?", [clientId, id]);
  return rows[0] ?? null;
}

// 학생 화면용 목록 (오래된 것부터, 정렬은 화면에서 한다)
async function listForStudent(clientId: string) {
  const [rows] = await db().query<ReportRow[]>(
    SELECT_REPORT + " WHERE r.scope = 'COMMON' OR r.reporter_id = ? ORDER BY r.id",
    [clientId, clientId],
  );
  return rows.map((row) => toView(row, clientId));
}

// 사감 선생님 화면용 목록 (개인 호실 신고 포함 전부)
async function listAll(clientId: string) {
  const [rows] = await db().query<ReportRow[]>(SELECT_REPORT + " ORDER BY r.id", [clientId]);
  return rows.map((row) => toView(row, clientId));
}

async function getForStudent(id: number, clientId: string) {
  const row = await findRow(id, clientId);
  if (row == null) throw new ApiError(404, "신고를 찾을 수 없어요.");
  if (!canStudentSee(row, clientId)) throw new ApiError(403, "개인 호실 신고는 본인과 사감 선생님만 볼 수 있어요.");
  return toView(row, clientId);
}

// ---------- 새 신고 ----------

const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"];

// 글자 칸 하나 검사: 앞뒤 공백을 빼고, 비었거나 너무 길면 에러
function textField(body: Record<string, unknown>, name: string, label: string, max: number) {
  const value = body[name];
  const text = typeof value == "string" ? value.trim() : "";
  if (text == "") throw new ApiError(400, label + "을(를) 적어 주세요.");
  if (text.length > max) throw new ApiError(400, label + "은(는) " + max + "자까지 적을 수 있어요.");
  return text;
}

// "data:image/png;base64,...." 모양의 사진을 파일 내용(Buffer)으로 바꾼다
function parsePhoto(value: unknown) {
  if (value == null || value === "") return null;
  if (typeof value != "string") throw new ApiError(400, "사진 형식이 잘못됐어요.");
  const match = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
  if (match == null) throw new ApiError(400, "사진 형식이 잘못됐어요.");
  const contentType = match[1]!;
  if (!PHOTO_TYPES.includes(contentType)) {
    throw new ApiError(400, "PNG, JPG, GIF, WEBP, AVIF 사진만 올릴 수 있어요.");
  }
  const data = Buffer.from(match[2]!, "base64");
  if (data.length == 0) throw new ApiError(400, "사진 형식이 잘못됐어요.");
  if (data.length > PHOTO_MAX_BYTES) throw new ApiError(413, "사진이 너무 커요. 10MB 이하로 올려 주세요.");
  return { contentType, data };
}

async function createReport(input: unknown, clientId: string) {
  if (input == null || typeof input != "object") throw new ApiError(400, "요청 형식이 잘못됐어요.");
  const body = input as Record<string, unknown>;

  const isRoom = body.type == "room";
  if (!isRoom && body.type != "public") throw new ApiError(400, "신고 종류가 잘못됐어요.");

  const title = textField(body, "title", "제목", 100);
  const facility = textField(body, "facility", "시설 종류", 30);
  const content = textField(body, "content", "고장 내용", 5000);
  let place: string | null = null;
  let room: string | null = null;
  if (isRoom) {
    room = textField(body, "room", "호실 번호", 4);
    if (!/^[0-9]+$/.test(room)) throw new ApiError(400, "호실 번호는 숫자로 적어 주세요.");
  } else {
    place = textField(body, "place", "장소", 100);
  }
  const photo = parsePhoto(body.photo);

  const conn = await db().getConnection();
  let id: number;
  try {
    await conn.beginTransaction();
    // 공용시설 신고는 신고한 사람도 같은 문제를 겪는 1명으로 센다
    const [result] = await conn.query<ResultSetHeader>(
      `INSERT INTO reports (reporter_id, scope, title, place, room_number, facility, content, same_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [clientId, isRoom ? "ROOM" : "COMMON", title, place, room, facility, content, isRoom ? 0 : 1],
    );
    id = result.insertId;
    if (photo != null) {
      await conn.query("INSERT INTO report_photos (report_id, content_type, data, byte_size) VALUES (?, ?, ?, ?)", [
        id,
        photo.contentType,
        photo.data,
        photo.data.length,
      ]);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  return getForStudent(id, clientId);
}

// ---------- 사진 ----------

interface PhotoRow extends RowDataPacket {
  content_type: string;
  data: Buffer;
  scope: string;
  reporter_id: string;
}

async function getPhoto(id: number, clientId: string, asAdmin: boolean) {
  const [rows] = await db().query<PhotoRow[]>(
    `SELECT p.content_type, p.data, r.scope, r.reporter_id
     FROM report_photos p JOIN reports r ON r.id = p.report_id WHERE p.report_id = ?`,
    [id],
  );
  const row = rows[0];
  if (row == null || (!asAdmin && !canStudentSee(row, clientId))) throw new ApiError(404, "사진이 없어요.");
  return { contentType: row.content_type, data: row.data };
}

// ---------- 나도 같은 문제예요 ----------

async function markSame(id: number, clientId: string) {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>("SELECT scope, reporter_id FROM reports WHERE id = ? FOR UPDATE", [
      id,
    ]);
    const row = rows[0] as { scope: string; reporter_id: string } | undefined;
    if (row == null || !canStudentSee(row, clientId)) throw new ApiError(404, "신고를 찾을 수 없어요.");
    if (row.scope == "ROOM") throw new ApiError(400, "개인 호실 신고에는 누를 수 없어요.");
    if (row.reporter_id == clientId) throw new ApiError(409, "내가 올린 신고예요.");

    // 이미 눌렀으면 아무것도 바꾸지 않는다 (두 번 눌러도 1번만 센다)
    const [mark] = await conn.query<ResultSetHeader>(
      "INSERT IGNORE INTO same_marks (report_id, client_id) VALUES (?, ?)",
      [id, clientId],
    );
    if (mark.affectedRows == 1) {
      await conn.query("UPDATE reports SET same_count = same_count + 1 WHERE id = ?", [id]);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  return getForStudent(id, clientId);
}

// ---------- 처리 상태 (사감 선생님) ----------

async function changeStatus(id: number, label: unknown, clientId: string) {
  const status = statusFromLabel(label);
  if (status == null) throw new ApiError(400, "처리 상태가 잘못됐어요.");
  const [result] = await db().query<ResultSetHeader>(
    "UPDATE reports SET status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?",
    [status, id],
  );
  if (result.affectedRows == 0) throw new ApiError(404, "신고를 찾을 수 없어요.");
  const row = await findRow(id, clientId);
  return toView(row!, clientId);
}

export { ApiError, changeStatus, createReport, getForStudent, getPhoto, listAll, listForStudent, markSame };
