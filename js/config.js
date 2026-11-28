// QR Menu settings for ONE restaurant.
//
// Leave both empty  -> DEMO mode: data stays in this browser (for sales demos).
// Fill both in      -> LIVE mode: guest phones, kitchen and admin connect through the
//                      restaurant's own Supabase project.
//
// Where to find them: Supabase -> Project Settings -> API
//   supabaseUrl: "Project URL", e.g. https://abcdefghijklmnop.supabase.co
//   supabaseKey: the "publishable" key (sb_publishable_...) or the legacy "anon public" key.
//                Never put the secret / service_role key here.
window.QM_CONFIG = {
  supabaseUrl: '',
  supabaseKey: ''
};
