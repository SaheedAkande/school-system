// The data layer for sessions. It only ever sees HASHES of tokens.
export function createSessionStore({ pool }) {
  return {
    async create(userId, tokenHash, expiresAt) {
      await pool.query(
        "INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)",
        [tokenHash, userId, expiresAt.toISOString()]
      );
    },
 
    // The user id for a live (not expired) session, or null
    async findUserId(tokenHash) {
      const result = await pool.query(
        "SELECT user_id FROM sessions WHERE id = $1 AND expires_at > now()",
        [tokenHash]
      );
      return result.rows[0]?.user_id ?? null;
    },
 
    async delete(tokenHash) {
      await pool.query("DELETE FROM sessions WHERE id = $1", [tokenHash]);
    },
 
    // Sign a user out everywhere, optionally keeping one session
    async deleteAllForUser(userId, exceptTokenHash = null) {
      if (exceptTokenHash) {
        await pool.query("DELETE FROM sessions WHERE user_id = $1 AND id <> $2", [userId, exceptTokenHash]);
      } else {
        await pool.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
      }
    },
 
    async deleteExpired() {
      await pool.query("DELETE FROM sessions WHERE expires_at <= now()");
    }
  };
}