import { handle } from "hono/cloudflare-pages";
import app from "../src/worker.js";

/*
 * Cloudflare Pages（Git 連携 / functions ディレクトリ）用のソースです。
 * このファイルは `npm run build:pages` で依存関係ごと
 * functions/[[path]].js にバンドルされます。
 *
 * Pages のビルド環境で npm install が走らなくても動くよう、
 * コミットする functions/[[path]].js は単体で完結させています。
 */
export const onRequest = handle(app);
