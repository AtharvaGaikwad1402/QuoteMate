console.log("Starting QuoteMate MCP...");
console.log("Has SUPABASE_URL:", Boolean(process.env.SUPABASE_URL));
console.log("Has SUPABASE_ANON_KEY:", Boolean(process.env.SUPABASE_ANON_KEY));

process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT EXCEPTION:", err);
  process.exit(1);
});
process.on("unhandledRejection", (err) => {
  console.error("UNHANDLED REJECTION:", err);
  process.exit(1);
});
