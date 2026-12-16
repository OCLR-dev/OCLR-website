# Sourced by the unprivileged installer and updater with xtrace disabled.
# Keep the URL in a shell variable until the database subprocess needs it.
prompt_migration() {
  local migration_user migration_password
  IFS= read -r -p 'Migration username [oclr_migrator]: ' migration_user || fail 'Run interactively to enter migration credentials.'
  migration_user=${migration_user:-oclr_migrator}
  IFS= read -r -s -p 'Migration password: ' migration_password || fail 'Run interactively to enter migration credentials.'
  printf '\n'
  [[ -n "$migration_password" ]] || fail 'A migration password is required.'
  migration_url=$(OCLR_PROMPT_USER="$migration_user" OCLR_PROMPT_PASSWORD="$migration_password" node --input-type=module - <<'NODE'
try {
  const url = new URL(process.env.DATABASE_URL);
  url.username = encodeURIComponent(process.env.OCLR_PROMPT_USER);
  url.password = encodeURIComponent(process.env.OCLR_PROMPT_PASSWORD);
  process.stdout.write(url.toString());
} catch {
  console.error('Cannot prepare migration credentials. Check the runtime database configuration privately.');
  process.exitCode = 1;
}
NODE
  )
}
