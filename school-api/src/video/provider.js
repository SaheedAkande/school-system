import { randomBytes } from "node:crypto";
 
// The video service. Like the payment and message providers, it is an object with
// the same few abilities whatever service is behind it:
//
//   newRoomId()                       a fresh, unguessable room name
//   joinUrl({ roomId, displayName })  the address a person opens to join
//
// This one builds links to a Jitsi Meet server. Jitsi is open source, and you can
// use the public meet.jit.si or run your own. Creating a room needs no account:
// the room exists when the first person opens its link.
export function createJitsiLinkProvider({ baseUrl = "https://meet.jit.si" } = {}) {
  return {
    name: "jitsi",
 
    // 18 random bytes: nobody can guess a room name, so knowing it is a kind of ticket
    newRoomId() {
      return "school-" + randomBytes(18).toString("base64url");
    },
 
    joinUrl({ roomId, displayName }) {
      const name = encodeURIComponent(JSON.stringify(String(displayName).slice(0, 60)));
      return baseUrl.replace(/\/+$/, "") + "/" + roomId + "#userInfo.displayName=" + name;
    }
  };
}