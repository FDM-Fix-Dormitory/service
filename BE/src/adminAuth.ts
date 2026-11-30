import type { RequestHandler } from "express";
import { createHash, timingSafeEqual } from "node:crypto";

// 관리자 페이지(/Admin)는 비밀번호를 알아야 열 수 있다.
// 브라우저 기본 로그인 창(HTTP Basic)을 쓰고, 아이디는 아무거나 넣어도 된다.
function sha256(text: string) {
  return createHash("sha256").update(text).digest();
}

function adminAuth(password: string): RequestHandler {
  const expected = sha256(password);
  return (req, res, next) => {
    const header = req.headers.authorization ?? "";
    if (header.startsWith("Basic ")) {
      const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
      const given = decoded.slice(decoded.indexOf(":") + 1);
      if (timingSafeEqual(sha256(given), expected)) return next();
    }
    res.set("WWW-Authenticate", 'Basic realm="FDM Admin", charset="UTF-8"');
    res.status(401).send("관리자 비밀번호가 필요합니다.");
  };
}

export { adminAuth };
