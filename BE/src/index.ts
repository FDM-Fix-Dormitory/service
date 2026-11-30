import express from "express";
import { fileURLToPath } from "node:url";
import { v1 } from "./api/v1.js";
import { configDotenv } from "dotenv";
import { checkEnv } from "./checkEnv.js";
import { adminAuth } from "./adminAuth.js";
import { initDb } from "./db.js";

configDotenv({ path: ".env" });
const missing = checkEnv(process.env);
if (missing.length > 0) throw new Error("필요한 환경변수가 없습니다: " + missing.join(", "));
const PORT = parseInt(process.env.PORT!);
// FE 정적 파일 폴더 (service/FE). src, dist 모두 BE 바로 아래라 같은 상대경로가 된다.
const FE_DIR = fileURLToPath(new URL("../../FE", import.meta.url));

// MySQL에 연결하고 테이블을 준비한다. 실패하면 서버를 켜지 않는다.
await initDb(process.env);

const app = express();
const adminOnly = adminAuth(process.env.ADMIN_PASSWORD!);

// 관리자 API(/api/v1/admin/...)도 관리자 페이지와 같은 비밀번호로 막는다
app.use("/api/v1/admin", adminOnly);
app.use("/api/v1", v1);

app.get("/", (req, res) => {
  res.redirect("/User/");
});
// 관리자 페이지는 비밀번호 확인 뒤에만 보낸다 (app.use 경로는 대소문자를 구분하지 않는다)
app.use("/Admin", adminOnly);
app.use(express.static(FE_DIR));

app.listen(PORT, () => {
  console.log(`http://localhost:${PORT} 에서 서버가 열렸습니다.`);
});
