// 서버를 켜는 데 꼭 필요한 환경변수 (BE/.env)
const REQUIRED_ENV = ["PORT", "ADMIN_PASSWORD", "DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"] as const;

// 비어 있는 환경변수 이름 목록. 다 있으면 빈 배열이다.
function checkEnv(env: NodeJS.ProcessEnv) {
  return REQUIRED_ENV.filter((name) => !env[name]);
}

export { checkEnv };
