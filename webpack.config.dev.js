const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');

module.exports = merge(common, {
  mode: 'development',
  devtool: 'inline-source-map',
  devServer: {
    liveReload: true,
    hot: true,
    open: true,
    // Links use clean URLs (/about), which Vercel maps to about.html. This does
    // the same for the local server.
    static: [{ directory: __dirname, staticOptions: { extensions: ['html'] } }],
  },
});
