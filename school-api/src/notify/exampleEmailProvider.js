import { PermanentError, TemporaryError } from "./providers.js";
 
export function createExampleEmailProvider({ apiKey, apiBase, fromAddress }) {
  return {
    channel: "email",
 
    async send({ id, to, subject, body }) {
      let response;
      try {
        response = await fetch(apiBase + "/messages", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + apiKey,
            "Content-Type": "application/json",
            "Idempotency-Key": id            // the same id on every retry: no duplicates
          },
          body: JSON.stringify({ from: fromAddress, to, subject, text: body })
        });
      } catch (error) {
        throw new TemporaryError("Could not reach the email service");   // the network dropped
      }
 
      // The meaning of each status code comes from YOUR provider's documentation.
      if (response.status === 429 || response.status >= 500) throw new TemporaryError("The email service is busy");
      if (response.status >= 400) throw new PermanentError("Rejected: " + response.status);
 
      const data = await response.json();
      return { providerMessageId: data.id };
    }
  };
}