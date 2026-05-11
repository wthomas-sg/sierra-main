// Copyright Sierra

import { info, time, isDateTimeWithinOperatingHours, type OperatingHours } from "@sierra/agent";
import { tools } from "../integration-types";
import { content, type SupportTeamHours } from "../content-types";

type DayKey = "sunday" | "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday";
const dayNames: DayKey[] = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
];

export const IsWithinHoursTool = tools.registerTool({
    name: "IsWithinHours",
    noCodeId: "IsWithinHours",
    type: "lookup",
    description:
        "Checks whether the current time falls within the configured support team hours (from the supportTeamHoursByDay CMS entry). Returns whether support is currently open, the current local time, and today's support window.",
    params: {},
    func: (_ctx, _params, controls) => {
        const hours: SupportTeamHours | undefined = content.supportTeamHoursByDay;
        if (!hours) {
            return controls.result({
                data: { is_within_hours: false },
                instructions: "Support hours configuration not found.",
            });
        }

        const timezone = hours.timezone;
        const nowIso = time.now(timezone);
        const weekday = dayNames[time.getDay(nowIso)];
        const currentMinutes = time.getHours(nowIso) * 60 + time.getMinutes(nowIso);

        const todayHours = hours[weekday];

        if (!todayHours.enabled) {
            info(`IsWithinHours: support is closed today (${weekday})`);
            return controls.result({
                data: { is_within_hours: false, timezone },
                instructions: `Support is closed today (${weekday}).`,
            });
        }

        const start = parseInt(todayHours.start, 10);
        const end = parseInt(todayHours.end, 10);
        const isWithin = isDateTimeWithinOperatingHours(hours as OperatingHours, nowIso);

        const fmt = (m: number) => `${Math.floor(m / 60)}:${(m % 60).toString().padStart(2, "0")}`;

        info(
            `IsWithinHours: ${weekday} ${fmt(currentMinutes)} — window ${fmt(start)}–${fmt(end)} — ${isWithin ? "open" : "closed"}`
        );

        return controls.result({
            data: {
                is_within_hours: isWithin,
                current_time: fmt(currentMinutes),
                timezone,
                todays_hours: `${fmt(start)} \u2013 ${fmt(end)}`,
            },
        });
    },
});
