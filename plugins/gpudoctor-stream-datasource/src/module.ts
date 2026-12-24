import { DataSourcePlugin } from '@grafana/data';
import { ConfigEditor } from './components/ConfigEditor';
import { QueryEditor } from './components/QueryEditor';
import { StreamDataSource } from './datasource';
import { StreamOptions, StreamQuery } from './types';

export const plugin = new DataSourcePlugin<StreamDataSource, StreamQuery, StreamOptions>(StreamDataSource)
  .setConfigEditor(ConfigEditor)
  .setQueryEditor(QueryEditor);
