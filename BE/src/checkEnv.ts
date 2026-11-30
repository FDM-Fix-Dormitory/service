function checkEnv(env: NodeJS.ProcessEnv) {
  if (!env.PORT) return false;
  if (!env.ADMIN_PASSWORD) return false;
  return true;
}

export { checkEnv };
