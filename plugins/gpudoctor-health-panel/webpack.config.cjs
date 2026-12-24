const path = require('path');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const pkg = require('./package.json');

const pluginId = 'gpudoctor-health-panel';
const today = new Date().toISOString().slice(0, 10);

module.exports = {
  entry: {
    module: './src/module.ts',
  },
  output: {
    clean: true,
    filename: '[name].js',
    library: {
      type: 'amd',
    },
    path: path.resolve(__dirname, 'dist'),
    publicPath: `public/plugins/${pluginId}/`,
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx'],
  },
  externals: [
    'lodash',
    'jquery',
    'moment',
    'slate',
    'emotion',
    '@emotion/react',
    '@emotion/css',
    'prismjs',
    'slate-plain-serializer',
    '@grafana/slate-react',
    'react',
    'react-dom',
    'react-redux',
    'redux',
    'rxjs',
    'react-router',
    'react-router-dom',
    'd3',
    'angular',
    '@grafana/ui',
    '@grafana/runtime',
    '@grafana/data',
  ],
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'ts-loader',
          options: {
            transpileOnly: false,
          },
        },
      },
    ],
  },
  plugins: [
    new CopyWebpackPlugin({
      patterns: [
        {
          from: 'src/plugin.json',
          to: 'plugin.json',
          transform(content) {
            return content
              .toString()
              .replace(/%VERSION%/g, pkg.version)
              .replace(/%TODAY%/g, today);
          },
        },
        {
          from: 'src/img',
          to: 'img',
        },
        {
          from: 'README.md',
          to: 'README.md',
        },
      ],
    }),
  ],
};
