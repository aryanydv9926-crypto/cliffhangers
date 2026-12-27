// Cliffhanger runtime configuration (this site has no build step, so there is no .env file to read).
// ONLY public values belong here: the project URL and the publishable/anon key. They are safe in a public repo
// BECAUSE Row Level Security protects the data (see supabase/migrations). NEVER put a service_role / sb_secret_ key here:
// supabase-client.js refuses to start if it finds one.
window.CONFIG={
 url:'https://ybexcpvvlxulgmgqtpxw.supabase.co',
 key:'sb_publishable_Y4VpYVJtEF6kHdSb53hKqg_1kDfOimY',
 // Set to true to run entirely in the browser with NO Supabase (accounts and data stay in this browser) - same as the demo Artifact.
 forceLocal:false,
 // Optional: your own licensed cinematic photo for the dashboard hero, e.g. 'assets/hero.jpg'.
 // If empty or the file fails to load, the built-in generated cinematic artwork is used.
 heroImage:''};
