import { handle } from "hono/cloudflare-pages";
import app from "../src/worker.js";

/*
 * Cloudflare Pages（Git 連携 / functions ディレクトリ）用のエントリです。
 * ルーティング・認証・D1 アクセスは src/worker.js をそのまま利用し、
 * public/ 配下の静的ファイルは Pages の ASSETS バインディングから配信します。
 */
export const onRequest = handle(app);
