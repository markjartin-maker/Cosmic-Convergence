// =====================================================================
// Site settings. Your Supabase keys go in js/keys.js (the same file as
// Uma TCG). Empty or missing keys = offline demo.
// Game numbers are NOT here: admins change them in Editors → Balance.
// =====================================================================
window.CONFIG = {
  SUPABASE_URL: (window.KEYS || {}).SUPABASE_URL || '',
  SUPABASE_ANON_KEY: (window.KEYS || {}).SUPABASE_ANON_KEY || '',
  APP_NAME: 'Cosmic Convergence',
  APP_SUBTITLE: 'Worlds Collide',
  // Which SQL file to run when the database is missing this game's tables.
  SCHEMA_FILE: 'supabase/g2-schema.sql',
};
