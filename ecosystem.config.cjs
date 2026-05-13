module.exports = {
  apps: [
    {
      name: 'telegram-timeout',
      script: 'main.js',
      cwd: __dirname,
      env: {
        NODE_ENV: 'production',
      },
      max_restarts: 10,
    },
  ],
}
