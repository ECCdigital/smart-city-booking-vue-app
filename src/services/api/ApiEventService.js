import store from "@/store";
import { getApiHttpBaseUrl } from "@/services/auth/authMode";
import { toAbsoluteHttpUrl } from "@/utils/absoluteHttpUrl";

export default {
  getEvents(tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/events`);
  },
  getEvent(id, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/events/${id}`);
  },
  /**
   * The bookings of the event's tickets, all of them, for whoever may change
   * the event (the backend's `event.bookings`, as the attendee list).
   */
  getEventBookings(id, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/events/${id}/bookings`);
  },
  /**
   * The tickets of the event, all of them, also those another member owns,
   * for whoever may change the event (the backend's `event.tickets`): the
   * public fields of each and its `ownerUserId`.
   */
  getTickets(id, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/events/${id}/tickets`);
  },
  getTags(tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/events/_meta/tags`);
  },
  getFlags(tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(`api/${t}/events/_meta/flags`);
  },
  addEvent(addTickets = false, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    const formData = { ...store.state.events.form };
    formData.tenantId = t;
    // The review (glossary "Prüfstatus") is written by its own operations
    // alone (`ApiReviewService`); a save never carries it.
    delete formData.review;
    // An event without an id is created (`POST`), one with an id updated.
    if (!formData.id) {
      return ApiClient.post(
        `api/${t}/events?withTickets=${addTickets}`,
        formData
      );
    }
    return ApiClient.put(`api/${t}/events?withTickets=${addTickets}`, formData);
  },
  deleteEvent(id, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.delete(`api/${t}/events/${id}`);
  },
  duplicateEvent(eventId) {
    return new Promise((resolve, reject) => {
      ApiClient.get(
        `api/${store.getters["tenants/currentTenantId"]}/events/${eventId}`
      )
        .then((getEventResponse) => {
          const event = Object.assign(new Object(), getEventResponse.data);

          delete event.id;
          delete event._id;
          // A copy is a new offer: it starts without the original's review.
          delete event.review;

          event.information.name = `${event.information.name} (Kopie)`;

          if (event) {
            // Naming the original lets the backend keep its stored location,
            // also an old one without a point (tickets#1610).
            ApiClient.post(
              `api/${
                store.getters["tenants/currentTenantId"]
              }/events?duplicateOf=${encodeURIComponent(eventId)}`,
              event
            )
              .then((putEventResponse) => {
                resolve(putEventResponse);
              })
              .catch((error) => {
                reject(error);
              });
          }
        })
        .catch((error) => {
          reject(error);
        });
    });
  },
  async publicEventCountCheck(tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return (await ApiClient.get(`api/${t}/events/count/check`)).data;
  },
  async getBookedSeatsCount(eventId, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return (await ApiClient.get(`api/${t}/events/${eventId}/count`)).data;
  },
  downloadEventIcal(eventId, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return ApiClient.get(
      `api/${t}/ical/events/${eventId}?includePast=true&includePrivate=true`
    );
  },
  downloadEventsIcal(ids, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    let query;

    if (ids && ids.length > 0) {
      query = `?ids=${ids.join(",")}`;
    } else {
      query = "";
    }
    return ApiClient.get(`api/${t}/ical/events${query}`);
  },
  // The feed URL is subscribed to from outside this app, so it carries
  // scheme and host also when the API base is relative (BFF mode).
  getEventFeedUrl(eventId, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    return toAbsoluteHttpUrl(
      `${getApiHttpBaseUrl()}/api/${t}/ical/feed/events/${eventId}`
    );
  },
  getEventsFeedUrl(ids, tenant) {
    const t = tenant || store.getters["tenants/currentTenantId"];
    let query;
    if (ids && ids.length > 0) {
      query = `?ids=${ids.join(",")}`;
    } else {
      query = "";
    }
    return toAbsoluteHttpUrl(
      `${getApiHttpBaseUrl()}/api/${t}/ical/feed/events${query}`
    );
  },
};
