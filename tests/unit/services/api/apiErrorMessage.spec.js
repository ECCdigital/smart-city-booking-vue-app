import { describe, expect, it, vi } from "vitest";
import i18n from "@/language/index";
import {
  lifecycleError,
  serverError,
  validationError,
} from "@tests/unit/support/api";
import {
  getApiErrorMessage,
  getBookingValidationReasons,
  getGroupReinstatementConflicts,
  getReinstatementConflicts,
  isForbiddenError,
  isLockBusyError,
  isMissingSecretOf,
  isOutOfReach,
  shouldRefetch,
  unpackBlobErrorBody,
} from "@/services/api/apiErrorMessage";

const FALLBACK = "Fallback";
const FORBIDDEN = i18n.t("errors.forbidden-codes.forbidden");
const SESSION_EXPIRED = i18n.t("errors.session-expired");
const CONFLICT = "Der Vorgang ist in diesem Zustand nicht möglich.";

/**
 * Characterisation: the 400 branch is unchanged by the permissions strand and
 * pinned here. The 403 branch was added for the 4.3.x error shape
 * `{ error, code, statusCode, params }`; the test that used to pin "a 403 body
 * is ignored" was rewritten in the same commit, deliberately.
 */
describe("getApiErrorMessage", () => {
  describe("on a 400 response", () => {
    it("returns a trimmed plain-text body", () => {
      const error = {
        response: { status: 400, data: "  Invalid template  " },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe("Invalid template");
    });

    it("returns a trimmed `message` field", () => {
      const error = {
        response: { status: 400, data: { message: "  Field missing  " } },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe("Field missing");
    });

    it("falls back on a blank body", () => {
      expect(
        getApiErrorMessage({ response: { status: 400, data: "   " } }, FALLBACK)
      ).toBe(FALLBACK);
      expect(
        getApiErrorMessage(
          { response: { status: 400, data: { message: "   " } } },
          FALLBACK
        )
      ).toBe(FALLBACK);
    });

    it("falls back on a body that is neither string nor `message`", () => {
      const error = {
        response: { status: 400, data: { error: "ValidationError" } },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(FALLBACK);
    });

    it("reads `invalid_status_change` - unreachable once the PUT carries no flags, still named", () => {
      const error = lifecycleError(400, "invalid_status_change", {
        status: "confirmed",
        requested: "requested",
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Dieser Statuswechsel ist nicht möglich."
      );
    });

    it("names the payment a booking born paid is missing (spec E10)", () => {
      const error = lifecycleError(400, "missing_payment_details", {
        status: "confirmed",
        missing: ["paymentMethod", "timePaid"],
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Eine als bezahlt angelegte Buchung braucht Zahlungsart und Zahldatum."
      );
    });

    it("asks for the reason of a suspension", () => {
      expect(
        getApiErrorMessage(
          lifecycleError(400, "suspension_reason_required"),
          FALLBACK
        )
      ).toBe("Für eine Sperre ist ein Grund nötig.");
    });

    it("says a booking cannot be born in the state the create PUT named", () => {
      const error = lifecycleError(400, "invalid_status", {
        status: "cancelled",
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "In diesem Zustand kann keine Buchung angelegt werden."
      );
    });

    describe("`secret_required`", () => {
      const secretRequired = (...missing) =>
        lifecycleError(400, "secret_required", { missing });

      it("names the field and why its stored secret no longer holds", () => {
        const error = secretRequired({
          field: "noreplyPassword",
          reason: "noreply_host_changed",
        });
        expect(getApiErrorMessage(error, FALLBACK)).toBe(
          "Der SMTP-Server ist neu. Geben Sie das Passwort erneut ein."
        );
      });

      it("names every secret it asks for", () => {
        const error = secretRequired(
          { field: "noreplyPassword", reason: "noreply_user_changed" },
          {
            field: "noreplyGraphClientSecret",
            reason: "noreply_graph_client_id_changed",
          }
        );
        expect(getApiErrorMessage(error, FALLBACK)).toBe(
          "Der SMTP-Benutzername ist neu. Geben Sie das Passwort erneut ein. " +
            "Die Client ID der Graph API ist neu. Geben Sie das Client Secret erneut ein."
        );
      });

      it("asks for the field's secret alone on a reason without its own text", () => {
        const error = secretRequired({
          field: "noreplyPassword",
          reason: "foo_changed",
        });
        expect(getApiErrorMessage(error, FALLBACK)).toBe(
          "Geben Sie das Passwort erneut ein."
        );
      });

      it("names the payment provider of an application's secret", () => {
        const error = secretRequired({
          type: "payment",
          id: "ePayBL",
          field: "certPassphrase",
          reason: "merchant_id_changed",
        });
        expect(getApiErrorMessage(error, FALLBACK)).toBe(
          "ePayBL: Die Mandantennummer ist neu. Geben Sie das Zertifikat-Passwort erneut ein."
        );
      });

      it("asks for a stored secret in general when it names none", () => {
        expect(getApiErrorMessage(secretRequired(), FALLBACK)).toBe(
          "Ein gespeichertes Geheimnis passt nicht mehr zu den geänderten Angaben. Geben Sie es erneut ein."
        );
      });

      it("asks for a stored secret in general on a field without its own text", () => {
        const error = secretRequired({
          type: "lock",
          id: "nuki",
          field: "apiToken",
          reason: "api_base_url_changed",
        });
        expect(getApiErrorMessage(error, FALLBACK)).toBe(
          "Ein gespeichertes Geheimnis passt nicht mehr zu den geänderten Angaben. Geben Sie es erneut ein."
        );
      });

      it("says the same sentence once for secrets that share it", () => {
        const error = secretRequired(
          {
            type: "lock",
            id: "nuki",
            field: "apiToken",
            reason: "api_base_url_changed",
          },
          {
            type: "lock",
            id: "pareva",
            field: "password",
            reason: "server_url_changed",
          }
        );
        expect(getApiErrorMessage(error, FALLBACK)).toBe(
          "Ein gespeichertes Geheimnis passt nicht mehr zu den geänderten Angaben. Geben Sie es erneut ein."
        );
      });
    });
  });

  describe("on a 403 response", () => {
    it("translates the generic `forbidden` code", () => {
      const error = {
        response: {
          status: 403,
          data: {
            error: "ForbiddenError",
            code: "forbidden",
            statusCode: 403,
            params: {},
          },
        },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(FORBIDDEN);
    });

    it("uses the generic message for a code without an entry", () => {
      const error = {
        response: {
          status: 403,
          data: {
            error: "ForbiddenError",
            code: "booking_already_rejected",
            statusCode: 403,
            params: {},
          },
        },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(FORBIDDEN);
    });

    it("hands `params` to the translation", () => {
      const spy = vi.spyOn(i18n, "t");
      const params = { bookingId: "42" };
      getApiErrorMessage(
        {
          response: {
            status: 403,
            data: {
              error: "ForbiddenError",
              code: "forbidden",
              statusCode: 403,
              params,
            },
          },
        },
        FALLBACK
      );
      expect(spy).toHaveBeenCalledWith(
        "errors.forbidden-codes.forbidden",
        params
      );
    });

    it("survives `params` that are not an object", () => {
      const error = {
        response: {
          status: 403,
          data: {
            error: "ForbiddenError",
            code: "forbidden",
            statusCode: 403,
            params: "nonsense",
          },
        },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(FORBIDDEN);
    });

    it("treats a 403 without the new shape as a generic denial", () => {
      // Kept as the fallback for a deployment still running an older BFF,
      // which answered a stale CSRF token with a 403 of its own. A current
      // BFF sends 419 for that — see the 419 block below.
      expect(
        getApiErrorMessage(
          {
            response: {
              status: 403,
              data: { success: false, message: "CSRF check failed" },
            },
          },
          FALLBACK
        )
      ).toBe(FORBIDDEN);
      expect(
        getApiErrorMessage(
          { response: { status: 403, data: "Forbidden" } },
          FALLBACK
        )
      ).toBe(FORBIDDEN);
      expect(getApiErrorMessage({ response: { status: 403 } }, FALLBACK)).toBe(
        FORBIDDEN
      );
    });

    it("ignores a `code` that does not come with `statusCode` 403", () => {
      const error = {
        response: {
          status: 403,
          data: { code: "some_other_code", statusCode: 400 },
        },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(FORBIDDEN);
    });

    it("reads the customer route's `{ code, message }` form", () => {
      const error = {
        response: {
          status: 403,
          data: {
            code: "booking_user_cancellation_disabled",
            message: "User cancellation is disabled",
          },
        },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Diese Buchung kann nicht vom Buchenden storniert werden."
      );
    });

    it("names the refused withdrawal of a business booking", () => {
      const error = lifecycleError(403, "booking_withdrawal_not_private", {
        bookingId: "bk-1",
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Eine geschäftliche Buchung kann nicht widerrufen werden."
      );
    });

    it("names the management gate of a declined tenant", () => {
      const error = lifecycleError(403, "tenant_declined", {
        tenantId: "tenant-b",
        supervisionLevel: "declined",
        supervisionChangedAt: "2026-09-24T10:00:00.000Z",
        supervisionReason: null,
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Dieser Mandant wurde vom Betreiber abgewiesen. Sie haben keinen Verwaltungszugriff mehr."
      );
    });
  });

  /**
   * The booking lifecycle answers a transition that no longer fits the stored
   * state with 409 (spec E5). The body comes in three forms: the full
   * `{ error, code, statusCode, params }`, the customer route's
   * `{ code, message }`, or nothing at all - and the reader has to name the
   * conflict in every one of them.
   */
  describe("on a 409 response", () => {
    it("names the state the booking is in now on `invalid_transition`", () => {
      const error = lifecycleError(409, "invalid_transition", {
        bookingId: "b1",
        status: "confirmed",
        transition: "confirm",
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Die Buchung ist inzwischen in einem anderen Zustand (Bestätigt)."
      );
    });

    it("omits the parenthesis when `params.status` is missing", () => {
      const error = lifecycleError(409, "invalid_transition", {
        bookingId: "b1",
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Die Buchung ist inzwischen in einem anderen Zustand."
      );
    });

    it("lists the diverging members of a group transition", () => {
      const error = lifecycleError(409, "invalid_transition", {
        bookingIds: ["b2", "b3"],
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Die Buchung ist inzwischen in einem anderen Zustand. Betroffene Buchungen: b2, b3"
      );
    });

    it("says an instance owner cannot be suspended", () => {
      expect(
        getApiErrorMessage(
          lifecycleError(409, "instance_owner_not_suspendable"),
          FALLBACK
        )
      ).toBe("Ein Instanz-Owner lässt sich nicht sperren.");
    });

    it.each([
      [
        400,
        "blacklist_reason_required",
        "Für einen Sperrlisten-Eintrag ist ein Grund nötig.",
      ],
      [
        400,
        "blacklist_value_invalid",
        "Bitte geben Sie eine vollständige Mailadresse ein oder den Teil ab dem @, etwa @wegwerf.de.",
      ],
      [
        409,
        "blacklist_entry_exists",
        "Für diese Adresse oder Domain gibt es schon einen Eintrag.",
      ],
      [
        404,
        "blacklist_entry_not_found",
        "Der Eintrag steht nicht mehr auf der Sperrliste.",
      ],
    ])("reads the blacklist's %i `%s`", (status, code, text) => {
      expect(getApiErrorMessage(lifecycleError(status, code), FALLBACK)).toBe(
        text
      );
    });

    it("reads `not_cancelled`", () => {
      expect(
        getApiErrorMessage(lifecycleError(409, "not_cancelled"), FALLBACK)
      ).toBe("Die Buchung ist nicht storniert.");
    });

    it("reads `withdrawal_request_changed`: the request seen is no longer the one open", () => {
      expect(
        getApiErrorMessage(
          lifecycleError(409, "withdrawal_request_changed"),
          FALLBACK
        )
      ).toBe(
        "Die Widerrufsanfrage hat sich inzwischen geändert. Bitte prüfen Sie die aktuelle Anfrage."
      );
    });

    it.each([
      ["a code without an entry", lifecycleError(409, "some_new_code")],
      [
        "the `{ code, message }` form with an unknown code",
        {
          response: {
            status: 409,
            data: { code: "booking_already_rejected", message: "Rejected" },
          },
        },
      ],
      ["an empty body", { response: { status: 409, data: "" } }],
      ["no body at all", { response: { status: 409 } }],
    ])("falls back to the generic conflict on %s", (_, error) => {
      expect(getApiErrorMessage(error, FALLBACK)).toBe(CONFLICT);
    });

    it("returns a readable string body as it is, like the 400 branch", () => {
      // Routes outside the lifecycle answer a 409 with a bare sentence; the
      // lifecycle's own 409s always carry a code.
      expect(
        getApiErrorMessage(
          { response: { status: 409, data: "  Konflikt  " } },
          FALLBACK
        )
      ).toBe("Konflikt");
    });

    it("reads the `{ code, message }` form when the code has an entry", () => {
      const error = {
        response: {
          status: 409,
          data: { code: "not_cancelled", message: "Booking is not cancelled" },
        },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "Die Buchung ist nicht storniert."
      );
    });
  });

  describe("on a 419 response", () => {
    it("reads the BFF's stale-CSRF answer as an expired session", () => {
      const error = {
        response: {
          status: 419,
          data: { success: false, message: "CSRF check failed" },
        },
      };
      expect(getApiErrorMessage(error, FALLBACK)).toBe(SESSION_EXPIRED);
      expect(getApiErrorMessage(error, FALLBACK)).not.toBe(FORBIDDEN);
    });

    it("ignores the body — every 419 means the same thing", () => {
      expect(getApiErrorMessage({ response: { status: 419 } }, FALLBACK)).toBe(
        SESSION_EXPIRED
      );
      expect(
        getApiErrorMessage(
          { response: { status: 419, data: "Page Expired" } },
          FALLBACK
        )
      ).toBe(SESSION_EXPIRED);
    });
  });

  describe("on a 404 response", () => {
    it("reads `booking_not_found` as a booking that is gone", () => {
      expect(
        getApiErrorMessage(lifecycleError(404, "booking_not_found"), FALLBACK)
      ).toBe("Die Buchung existiert nicht mehr.");
    });

    it("keeps the fallback for every other 404", () => {
      expect(
        getApiErrorMessage(lifecycleError(404, "some_other_code"), FALLBACK)
      ).toBe(FALLBACK);
      expect(getApiErrorMessage({ response: { status: 404 } }, FALLBACK)).toBe(
        FALLBACK
      );
    });
  });

  /**
   * Saving an access point makes the backend ask the provider (Nuki lists its
   * locks to check the mode); when the provider refuses the token it answers
   * 502, when it does not answer at all 503, both with `params.provider`. The
   * coded sentence names the provider and, on a 503, says that nothing was
   * saved. The generic entry of each status is reached without a code - a
   * bare gateway 502 or a maintenance 503 on any screen - so it names neither
   * a provider nor a save.
   */
  describe("on a 502 response", () => {
    it("names the provider that rejected the access", () => {
      const error = lifecycleError(502, "access_provider_rejected", {
        provider: "nuki",
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "nuki hat den Zugriff abgelehnt. Bitte die Anwendung des Mandanten prüfen."
      );
    });

    it("falls back to the generic bad-gateway sentence on an unknown code", () => {
      expect(
        getApiErrorMessage(lifecycleError(502, "some_new_code"), FALLBACK)
      ).toBe(
        "Ein angebundener Dienst hat die Anfrage abgelehnt. Bitte später erneut versuchen."
      );
    });

    it("uses the same generic sentence without a body", () => {
      expect(getApiErrorMessage({ response: { status: 502 } }, FALLBACK)).toBe(
        "Ein angebundener Dienst hat die Anfrage abgelehnt. Bitte später erneut versuchen."
      );
    });
  });

  describe("on a 503 response", () => {
    it("names the provider that is unreachable and says nothing was saved", () => {
      const error = lifecycleError(503, "access_provider_unreachable", {
        provider: "nuki",
      });
      expect(getApiErrorMessage(error, FALLBACK)).toBe(
        "nuki ist gerade nicht erreichbar. Die Einstellung wurde nicht gespeichert. Bitte später erneut versuchen."
      );
    });

    it("falls back to the generic unavailable sentence on an unknown code", () => {
      expect(
        getApiErrorMessage(lifecycleError(503, "some_new_code"), FALLBACK)
      ).toBe(
        "Ein angebundener Dienst ist gerade nicht erreichbar. Bitte später erneut versuchen."
      );
    });

    it("uses the same generic sentence without a body", () => {
      expect(getApiErrorMessage({ response: { status: 503 } }, FALLBACK)).toBe(
        "Ein angebundener Dienst ist gerade nicht erreichbar. Bitte später erneut versuchen."
      );
    });
  });

  describe("on any other status", () => {
    it("ignores a 404 and a 500 body", () => {
      expect(
        getApiErrorMessage(
          { response: { status: 404, data: "Not found" } },
          FALLBACK
        )
      ).toBe(FALLBACK);
      expect(
        getApiErrorMessage(
          { response: { status: 500, data: { message: "Server error" } } },
          FALLBACK
        )
      ).toBe(FALLBACK);
    });
  });

  it("falls back when there is no response at all", () => {
    expect(getApiErrorMessage(new Error("Network Error"), FALLBACK)).toBe(
      FALLBACK
    );
    expect(getApiErrorMessage(undefined, FALLBACK)).toBe(FALLBACK);
    expect(getApiErrorMessage(null, FALLBACK)).toBe(FALLBACK);
  });

  it("passes the fallback through unchanged, whatever it is", () => {
    expect(getApiErrorMessage(undefined, undefined)).toBeUndefined();
  });
});

function blobError(body, { status = 403, type = "application/json" } = {}) {
  const error = new Error("Request failed with status code " + status);
  error.response = { status, data: new Blob([body], { type }) };
  return error;
}

describe("unpackBlobErrorBody", () => {
  it("returns the error untouched when the body is not a Blob", async () => {
    const error = { response: { status: 403, data: { code: "forbidden" } } };
    await expect(unpackBlobErrorBody(error)).resolves.toBe(error);
  });

  it("returns errors without a response untouched", async () => {
    const error = new Error("Network Error");
    await expect(unpackBlobErrorBody(error)).resolves.toBe(error);
    await expect(unpackBlobErrorBody(undefined)).resolves.toBeUndefined();
  });

  it("parses a JSON body", async () => {
    const unpacked = await unpackBlobErrorBody(
      blobError(JSON.stringify({ error: "ForbiddenError", code: "forbidden" }))
    );
    expect(unpacked.response.data).toEqual({
      error: "ForbiddenError",
      code: "forbidden",
    });
    expect(unpacked.response.status).toBe(403);
  });

  it("returns a non-JSON body as trimmed text", async () => {
    const unpacked = await unpackBlobErrorBody(
      blobError("  Template is invalid  ", {
        status: 400,
        type: "text/plain",
      })
    );
    expect(unpacked.response.data).toBe("Template is invalid");
  });

  it("returns null for an empty body", async () => {
    const unpacked = await unpackBlobErrorBody(blobError("   "));
    expect(unpacked.response.data).toBeNull();
  });

  it("returns null when the Blob cannot be read", async () => {
    const error = new Error("boom");
    const blob = new Blob(["{}"]);
    vi.spyOn(blob, "text").mockRejectedValue(new Error("unreadable"));
    error.response = { status: 403, data: blob };
    const unpacked = await unpackBlobErrorBody(error);
    expect(unpacked.response.data).toBeNull();
  });

  it("keeps the axios message reachable", async () => {
    const unpacked = await unpackBlobErrorBody(blobError("{}"));
    expect(unpacked.message).toBe("Request failed with status code 403");
  });

  it("makes a blob 419 readable for getApiErrorMessage", async () => {
    const unpacked = await unpackBlobErrorBody(
      blobError(
        JSON.stringify({ success: false, message: "CSRF check failed" }),
        {
          status: 419,
        }
      )
    );
    expect(getApiErrorMessage(unpacked, FALLBACK)).toBe(SESSION_EXPIRED);
  });

  it("makes a blob 403 readable for getApiErrorMessage", async () => {
    const unpacked = await unpackBlobErrorBody(
      blobError(
        JSON.stringify({
          error: "ForbiddenError",
          code: "forbidden",
          statusCode: 403,
          params: {},
        })
      )
    );
    expect(getApiErrorMessage(unpacked, FALLBACK)).toBe(FORBIDDEN);
  });
});

/**
 * The predicate the list screens read. It answers one question - "was this
 * refused?" - and deliberately says nothing about an empty result: a 200 with
 * `[]` means "nothing there", a 403 means "no access", and the two must stay
 * tellable apart.
 *
 * Reading the status alone means the BFF's own CSRF 403 matches too. That is
 * pinned as the current imprecision, not endorsed: spec §E3 moves CSRF off 403
 * because a stale session is not a denial. No caller of this predicate can hit
 * it - the CSRF guard fires on writes only.
 */
describe("isForbiddenError", () => {
  it("is true for a 403, whatever the body looks like", () => {
    expect(
      isForbiddenError({
        response: {
          status: 403,
          data: {
            error: "ForbiddenError",
            code: "forbidden",
            statusCode: 403,
            params: {},
          },
        },
      })
    ).toBe(true);
    expect(isForbiddenError({ response: { status: 403 } })).toBe(true);
    // Known imprecision, see the block comment above.
    expect(
      isForbiddenError({
        response: { status: 403, data: { message: "CSRF check failed" } },
      })
    ).toBe(true);
  });

  it("is false for every other status", () => {
    expect(isForbiddenError({ response: { status: 401 } })).toBe(false);
    expect(isForbiddenError({ response: { status: 404 } })).toBe(false);
    expect(isForbiddenError({ response: { status: 500 } })).toBe(false);
  });

  it("is false when there is no response at all", () => {
    expect(isForbiddenError(new Error("Network Error"))).toBe(false);
    expect(isForbiddenError(undefined)).toBe(false);
    expect(isForbiddenError(null)).toBe(false);
  });
});

/**
 * Since 4.3.x a record the caller may not see answers 404 rather than 403, so
 * that its existence stays hidden. Wherever the UI only asks "may this be
 * shown at all?", the two statuses are one question.
 */
describe("isOutOfReach", () => {
  it("reads a denial as out of reach", () => {
    expect(isOutOfReach({ response: { status: 403 } })).toBe(true);
  });

  it("reads a 404 as out of reach too", () => {
    expect(isOutOfReach({ response: { status: 404 } })).toBe(true);
  });

  it("does not read any other status as out of reach", () => {
    expect(isOutOfReach({ response: { status: 401 } })).toBe(false);
    expect(isOutOfReach({ response: { status: 500 } })).toBe(false);
  });

  it("does not read an error without a response as out of reach", () => {
    expect(isOutOfReach(new Error("Network Error"))).toBe(false);
    expect(isOutOfReach(undefined)).toBe(false);
  });
});

/**
 * Lock Busy: the lock is still carrying out its previous command. The backend
 * answers a real HTTP 423 with `code: "lock_busy"`; either half alone is
 * enough, so a bare 423 and a body naming the code on another status both
 * read as busy.
 */
describe("isLockBusyError", () => {
  it("reads a 423 without a body as busy", () => {
    expect(isLockBusyError({ response: { status: 423 } })).toBe(true);
  });

  it("reads a body naming lock_busy as busy whatever the status", () => {
    expect(
      isLockBusyError({
        response: { status: 500, data: { code: "lock_busy" } },
      })
    ).toBe(true);
  });

  it("does not read any other error as busy", () => {
    expect(isLockBusyError({ response: { status: 403 } })).toBe(false);
    expect(
      isLockBusyError({
        response: { status: 500, data: { code: "forbidden" } },
      })
    ).toBe(false);
  });

  it("does not read an error without a response as busy", () => {
    expect(isLockBusyError(new Error("Network Error"))).toBe(false);
    expect(isLockBusyError(undefined)).toBe(false);
  });
});

/**
 * The refetch rule of spec E5: after every 409 and 404 the host reloads the
 * booking or the list, so that the screen shows the server's state again. The
 * predicate answers that one question; the message is `getApiErrorMessage`'s.
 */
describe("shouldRefetch", () => {
  it("is true after a 409, whatever the body", () => {
    expect(shouldRefetch(lifecycleError(409, "invalid_transition"))).toBe(true);
    expect(shouldRefetch({ response: { status: 409 } })).toBe(true);
  });

  it("is true after a 404", () => {
    expect(shouldRefetch(lifecycleError(404, "booking_not_found"))).toBe(true);
  });

  it("is false for every other status", () => {
    expect(shouldRefetch({ response: { status: 400 } })).toBe(false);
    expect(shouldRefetch({ response: { status: 403 } })).toBe(false);
    expect(shouldRefetch({ response: { status: 500 } })).toBe(false);
  });

  it("is false when there is no response at all", () => {
    expect(shouldRefetch(new Error("Network Error"))).toBe(false);
    expect(shouldRefetch(undefined)).toBe(false);
  });
});

/**
 * A transition writes the stored booking, and a booking that no longer passes
 * the backend's schema answers 400 `ValidationError` with `details[]`. Each
 * detail reads as the title of the booking form's validation table, a field
 * without one by its name (ECCdigital/tickets#187).
 */
describe("getBookingValidationReasons", () => {
  it("names each detail by the title of the booking form's table", () => {
    const error = validationError([
      { field: "mail", code: "required", params: {} },
      { field: "timeEnd", code: "greater_equal_than", params: {} },
    ]);
    expect(getBookingValidationReasons(error)).toEqual([
      "E-Mail fehlt",
      "Ungültige Endzeit",
    ]);
  });

  it("names a field without its own text by its name", () => {
    const error = validationError([
      { field: "zipCode", code: "invalid_format", params: {} },
    ]);
    expect(getBookingValidationReasons(error)).toEqual([
      "Angabe „zipCode“ ungültig",
    ]);
  });

  it("has none for any other error", () => {
    expect(getBookingValidationReasons(serverError(400))).toEqual([]);
    expect(getBookingValidationReasons(serverError(500))).toEqual([]);
    expect(getBookingValidationReasons(new Error("Network Error"))).toEqual([]);
  });
});

/** The conflicts of a reinstatement that would book twice. */
describe("getReinstatementConflicts", () => {
  it("reads the conflicts of a 409 booking_reinstatement_conflict", () => {
    const conflicts = [{ bookableId: "room-a", title: "Raum A", bookings: [] }];

    expect(
      getReinstatementConflicts(
        lifecycleError(409, "booking_reinstatement_conflict", { conflicts })
      )
    ).toEqual(conflicts);
  });

  it("is null for any other error", () => {
    expect(
      getReinstatementConflicts(lifecycleError(409, "invalid_transition"))
    ).toBeNull();
    expect(getReinstatementConflicts(serverError())).toBeNull();
    expect(getReinstatementConflicts(undefined)).toBeNull();
  });
});

describe("getGroupReinstatementConflicts", () => {
  it("answers the conflicts per member of a 409 group_booking_reinstatement_conflict", () => {
    const conflicts = [{ bookingId: "bk-2", conflicts: [] }];
    const error = lifecycleError(409, "group_booking_reinstatement_conflict", {
      groupBookingId: "grp-1",
      conflicts,
    });

    expect(getGroupReinstatementConflicts(error)).toEqual(conflicts);
  });

  it("answers null for any other error", () => {
    expect(
      getGroupReinstatementConflicts(lifecycleError(409, "invalid_transition"))
    ).toBeNull();
    expect(getGroupReinstatementConflicts(serverError())).toBeNull();
    expect(getGroupReinstatementConflicts(undefined)).toBeNull();
  });
});

describe("isMissingSecretOf", () => {
  const ePayBL = { type: "payment", id: "ePayBL" };

  it("matches the tenant's own secret without an app", () => {
    const entry = { field: "noreplyPassword", reason: "noreply_host_changed" };
    expect(isMissingSecretOf(entry, "noreplyPassword")).toBe(true);
    expect(isMissingSecretOf(entry, "noreplyPassword", ePayBL)).toBe(false);
  });

  it("matches an app's secret by its type and id", () => {
    const entry = {
      type: "payment",
      id: "ePayBL",
      field: "certPassphrase",
      reason: "merchant_id_changed",
    };
    expect(isMissingSecretOf(entry, "certPassphrase", ePayBL)).toBe(true);
    expect(isMissingSecretOf(entry, "certPassphrase")).toBe(false);
    expect(
      isMissingSecretOf(entry, "certPassphrase", {
        type: "payment",
        id: "pmPayment",
      })
    ).toBe(false);
    expect(isMissingSecretOf(entry, "clientP12", ePayBL)).toBe(false);
  });
});
