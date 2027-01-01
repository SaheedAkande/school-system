import { createAcademicStore } from "./academicStore.js";
import { createAnnouncementStore } from "./announcementStore.js";
import { createAttendanceStore } from "./attendanceStore.js";
import { createLedgerStore } from "./ledgerStore.js";
import { createPaymentStore } from "./paymentStore.js";
import { createNotificationStore } from "./notificationStore.js";
import { createLiveClassStore } from "./liveClassStore.js";
import { createSchoolStore } from "./schoolStore.js";
import { createScoreStore } from "./scoreStore.js";
import { createSessionStore } from "./sessionStore.js";
import { createStudentStore } from "./studentStore.js";
import { createUserStore } from "./userStore.js";
 
// Builds every store, all sharing one database pool
export function createStores(pool) {
  return {
    schoolStore: createSchoolStore({ pool }),
    userStore: createUserStore({ pool }),
    sessionStore: createSessionStore({ pool }),
    studentStore: createStudentStore({ pool }),
    academicStore: createAcademicStore({ pool }),
    scoreStore: createScoreStore({ pool }),
    attendanceStore: createAttendanceStore({ pool }),
    announcementStore: createAnnouncementStore({ pool }),
    ledgerStore: createLedgerStore({ pool }),
    paymentStore: createPaymentStore({ pool }),
    notificationStore: createNotificationStore({ pool }),
    liveClassStore: createLiveClassStore({ pool })
  };
}