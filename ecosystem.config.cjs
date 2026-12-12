// PM2: pm2 start ecosystem.config.cjs  →  pm2 save
module.exports = {
  apps: [
    {
      name: 'rikbuild',
      cwd: __dirname,
      script: 'apps/server/dist/index.js',
      node_args: '--enable-source-maps',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '1G',
      kill_timeout: 10000,
    },
  ],
}
