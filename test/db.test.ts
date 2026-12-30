import { expect, it } from "vitest";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { connect } from "../server/db.js";
import { Engine } from "../server/engine.js";
import { SOL, world } from "./fake.js";

it("works through the real database driver, many queries at once", async () => {
  const w = await world(); const server = new PGLiteSocketServer({ db: w.pg as never, port: 5499, host: "127.0.0.1", maxConnections: 5 } as never); await server.start();
  const db = connect("postgresql://postgres:x@127.0.0.1:5499/postgres", false);
  const engine = new Engine({ ...w.engine.e, db });
  w.chain.bal = SOL; await engine.tick();
  const rows = await Promise.all(Array.from({ length: 12 }, () => db.q("select * from nygf.drawings")));
  expect(rows.every((r) => r[0].gift_lamports === SOL / 10n)).toBe(true); expect(rows[0][0].closes_at).toBeInstanceOf(Date);
  await server.stop();
}, 40_000);
