import { cleanHeader, fitSms } from "../lib/contact.js";
 
// What each message SAYS. Pure functions: details in, text out. Nothing here
// sends anything or touches the database, so they are easy to test.
//
// Every email is PLAIN TEXT. (HTML emails need every inserted name and message
// escaped, or a clever name could inject links. Plain text avoids the problem.)
 
const footer = (school, unsubscribeUrl) =>
  "\n--\n" + school + "\nTo stop getting emails like this, open: " + unsubscribeUrl + "\n";
 
export function feeReminder({ school, parentName, studentName, balanceText, unsubscribeUrl }) {
  return {
    email: {
      subject: cleanHeader("Fee reminder for " + studentName),
      body:
        "Dear " + parentName + ",\n\n" +
        studentName + " has an outstanding balance of " + balanceText + " at " + school + ".\n" +
        "You can see the statement and pay online after signing in.\n" + footer(school, unsubscribeUrl)
    },
    sms: fitSms(school + ": " + studentName + " has an outstanding balance of " + balanceText + ".")
  };
}
 
export function paymentReceived({ school, parentName, studentName, amountText, receiptNo, balanceText, unsubscribeUrl }) {
  return {
    email: {
      subject: cleanHeader("Payment received for " + studentName + " (receipt " + receiptNo + ")"),
      body:
        "Dear " + parentName + ",\n\n" +
        "We have received your payment of " + amountText + " for " + studentName + ".\n" +
        "Receipt number: " + receiptNo + "\nBalance now: " + balanceText + "\n\nThank you.\n" + footer(school, unsubscribeUrl)
    },
    sms: fitSms(school + ": payment of " + amountText + " received for " + studentName + ". Receipt " + receiptNo + ".")
  };
}
 
export function announcement({ school, recipientName, title, body, unsubscribeUrl }) {
  return {
    email: {
      subject: cleanHeader(title),
      body: "Dear " + recipientName + ",\n\n" + body + "\n" + footer(school, unsubscribeUrl)
    },
    sms: fitSms(school + ": " + title)
  };
}
 
export function liveClassNew({ school, recipientName, title, className, whenText, unsubscribeUrl }) {
  return {
    email: {
      subject: cleanHeader("Live class: " + title),
      body:
        "Dear " + recipientName + ",\n\nA live class has been scheduled for " + className + ".\n" +
        title + "\nWhen: " + whenText + "\n\nSign in and open Live classes to join.\n" + footer(school, unsubscribeUrl)
    },
    sms: fitSms(school + ": live class \"" + title + "\" for " + className + " on " + whenText + ".")
  };
}
 
export function liveClassSoon({ school, recipientName, title, whenText, unsubscribeUrl }) {
  return {
    email: {
      subject: cleanHeader("Starting soon: " + title),
      body:
        "Dear " + recipientName + ",\n\nYour live class starts soon.\n" + title + "\nWhen: " + whenText +
        "\n\nSign in and open Live classes to join.\n" + footer(school, unsubscribeUrl)
    },
    sms: fitSms(school + ": live class \"" + title + "\" starts soon (" + whenText + ").")
  };
}