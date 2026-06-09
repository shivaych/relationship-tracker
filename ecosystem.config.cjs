// PM2 config — Relationship Database.
// .cjs (not .js) because package.json has "type":"module"; PM2 needs CommonJS.
// No web UI on self-host: the Vercel deployment exposed only a cron function
// (/api/cron/track @ 13:00 UTC). Here we run the equivalent canonical script
// (scripts/run-once.ts) directly via tsx on the same daily schedule.
module.exports = {
  apps: [
    {
      name: "relationship-db",
      cwd: __dirname,
      script: "node_modules/.bin/tsx",
      args: "scripts/run-once.ts",
      autorestart: false,
      cron_restart: "0 13 * * *",
      time: true,
      max_memory_restart: "512M",
      env: { NODE_ENV: "production", TZ: "UTC" },
    },
  ],
};
