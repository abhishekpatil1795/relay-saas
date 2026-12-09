import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

// All bigint columns contain epoch milliseconds or application-sized counters.
pg.types.setTypeParser(20, (value) => Number(value));
export function database(executor) {
  function prepare(sql) {
    let parameter = 0;
    const query = sql.replace(/\?/g, () => "$" + ++parameter);
    function statement(values) {
      async function run(client = executor) {
        const result = await client.query(query, values);
        return {
          results: result.rows,
          meta: { changes: result.rowCount ?? result.affectedRows ?? 0 },
        };
      }
      return {
        bind: (...args) => statement(args),
        run,
        all: () => run(),
        first: async () => (await run()).results[0] ?? null,
      };
    }
    return statement([]);
  }

  async function transaction(operation) {
    const client = await executor.connect();
    try {
      await client.query("BEGIN");
      const result = await operation({
        ...database(client),
        execute: (statement) => statement.run(client),
      });
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  function batch(statements) {
    return transaction(async (tx) => {
      const results = [];
      for (const entry of statements) {
        const { statement, ifChanged } = entry.statement
          ? entry
          : { statement: entry };
        const skipped =
          ifChanged !== undefined && !results[ifChanged]?.meta.changes;
        results.push(
          skipped
            ? { results: [], meta: { changes: 0 } }
            : await tx.execute(statement),
        );
      }
      return results;
    });
  }
  return { prepare, batch, transaction };
}

export function openPool(connectionString) {
  return new pg.Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  });
}

export async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(48173209)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
    );
    const directory = new URL("./migrations/", import.meta.url);
    for (const name of (await readdir(directory))
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      if (
        (
          await client.query(
            "SELECT name FROM schema_migrations WHERE name=$1",
            [name],
          )
        ).rowCount
      )
        continue;
      await client.query(await readFile(new URL(name, directory), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [
        name,
      ]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
