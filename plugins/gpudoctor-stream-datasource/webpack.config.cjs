const path = require('path');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const pkg = require('./package.json');
const pluginJson = require('./src/plugin.json');

const today = new Date().toISOString().slice(0, 10);

module.exports = {
  entry: { module: './src/module.ts' },
  output: {
    clean: true,
    filename: '[name].js',
    library: { type: 'amd' },
    path: path.resolve(__dirname, 'dist'),
    publicPath: `public/plugins/${pluginJson.id}/`,
  },
  resolve: { extensions: ['.ts', '.tsx', '.js', '.jsx'] },
  externals: [
    'lodash',
    'react',
    'react-dom',
    'rxjs',
    'rxjs/operators',
    '@emotion/css',
    '@emotion/react',
    '@grafana/ui',
    '@grafana/runtime',
    '@grafana/data',
  ],
  module: {
    rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: { loader: 'ts-loader' } }],
  },
  plugins: [
    new CopyWebpackPlugin({
      patterns: [
        {
          from: 'src/plugin.json',
          to: 'plugin.json',
          transform(content) {
            return content.toString().replace(/%VERSION%/g, pkg.version).replace(/%TODAY%/g, today);
          },
        },
        { from: 'src/img', to: 'img' },
        { from: 'README.md', to: 'README.md' },
      ],
    }),
  ],
};
