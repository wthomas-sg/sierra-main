// Copyright Sierra

import { time, makeDuration } from "@sierra/agent";

const TZ_OFFSETS: { [key: string]: number } = {
    EST: -5,
    EDT: -4,
    CST: -6,
    CDT: -5,
    MST: -7,
    MDT: -6,
    PST: -8,
    PDT: -7,
    AST: -4,
    AKST: -9,
    AKDT: -8,
    HST: -10,
    HAST: -10,
    HADT: -9,
};

/**
 * Parses a Workato Event_Datetime_Local string into a UTC Date.
 * Expected format: "MM/DD/YYYY at HH:MMAM/PM TZ"
 */
export function parseEventDatetime(dateStr: string): Date | null {
    const match = dateStr.match(
        /^(\d{2})\/(\d{2})\/(\d{4})\s+at\s+(\d{1,2}):(\d{2})(AM|PM)\s+(\w+)$/i
    );
    if (!match) {
        return null;
    }

    const [, monthStr, dayStr, yearStr, hourStr, minuteStr, ampm, tz] = match;
    let hour = parseInt(hourStr, 10);
    const minute = parseInt(minuteStr, 10);
    const month = parseInt(monthStr, 10);
    const day = parseInt(dayStr, 10);
    const year = parseInt(yearStr, 10);

    if (ampm.toUpperCase() === "AM" && hour === 12) {
        hour = 0;
    }
    if (ampm.toUpperCase() === "PM" && hour !== 12) {
        hour += 12;
    }

    const offsetHours = TZ_OFFSETS[tz.toUpperCase()] ?? 0;

    return new Date(Date.UTC(year, month - 1, day, hour - offsetHours, minute));
}

export type EventTimeStatus = {
    within_24_hours: boolean;
    within_48_hours: boolean;
    hours_until_event: number;
};

/**
 * Computes 24/48-hour proximity for an Event_Datetime_Local string.
 * Returns null if the datetime cannot be parsed.
 */
export function computeEventTimeStatus(eventDatetime: string): EventTimeStatus | null {
    const eventDate = parseEventDatetime(eventDatetime);
    if (!eventDate) {
        return null;
    }

    const nowUtc = new Date(time.utcNow());
    const diffMs = eventDate.getTime() - nowUtc.getTime();
    const diffHours = diffMs / makeDuration(1, "hours");

    return {
        within_24_hours: diffMs <= makeDuration(24, "hours"),
        within_48_hours: diffMs <= makeDuration(48, "hours"),
        hours_until_event: Math.round(diffHours * 10) / 10,
    };
}
