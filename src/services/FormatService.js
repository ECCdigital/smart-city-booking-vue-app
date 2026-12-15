import moment from "moment";
import "moment/locale/de";

moment.locale("de");

function createDateTimeObject(input) {
  let dateTimeObject = input;

  // If we've just a time, we're creating a date object of today to format it correctly
  if (typeof input === "string" && input.includes(":") && input.length === 5) {
    const today = new Date();
    today.setHours(input.split(":")[0]);
    today.setMinutes(input.split(":")[1]);

    return today;
  }

  if (!_.isDate(input)) {
    dateTimeObject = new Date(input);
  }

  return dateTimeObject;
}

export default {
  bytes(bytes) {
    if (!bytes && bytes !== 0) return "—";
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  },
  currency(number, currency = "EUR", locale = "de-DE") {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency,
    }).format(number);
  },
  date(date, dateStyle = "short", locale = "de-DE") {
    if (!date) return "";
    return new Intl.DateTimeFormat(locale, { dateStyle }).format(
      createDateTimeObject(date)
    );
  },
  /**
   * Date and time in one, "15.11.23, 00:13" - the admin's stamp on a booking.
   * Takes a timestamp, an ISO string or a Date; unlike `date()` it does not
   * read a bare "HH:MM", so it needs no lodash.
   */
  dateTime(date, locale = "de-DE") {
    if (!date) return "";
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeStyle: "short",
    }).format(date instanceof Date ? date : new Date(date));
  },
  /** "17.11.26, 10:00 – 12:00", the end with its date on another day. */
  dateTimeRange(begin, end, locale = "de-DE") {
    if (!begin) return "";
    const from = this.dateTime(begin, locale);
    if (!end) return from;
    const sameDay =
      new Date(begin).toDateString() === new Date(end).toDateString();
    const to = sameDay
      ? new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(
          new Date(end)
        )
      : this.dateTime(end, locale);
    return `${from} – ${to}`;
  },
  time(time, timeStyle = "short", locale = "de-DE") {
    if (!time) return "";
    return new Intl.DateTimeFormat(locale, { timeStyle }).format(
      createDateTimeObject(time)
    );
  },
  fullDateTime(dateString) {
    if (!dateString) return "";
    return moment(dateString).format("LLLL");
  },
  fullDateTimeRange(startDate, endDate) {
    if (!startDate && !endDate) return "";
    if (startDate && endDate) {
      const start = moment(startDate).format("LLLL");
      const end = moment(endDate).format("LLLL");
      return `${start} - ${end}`;
    } else {
      return "Zeitraum nicht verfügbar";
    }
  },
};
