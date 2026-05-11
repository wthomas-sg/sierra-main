// Copyright Sierra

import { useState } from "react";
import {
    defaultReactWebConfig,
    reactDeclaration,
    CarouselDeclaration,
    ChatImageDeclaration,
    DateTimeSelectorDeclaration,
} from "@sierra/web-react";
import type { AttachmentHandlerOpts } from "@sierra/web";

// Import css for the built-in components
import "@sierra/web-react/dist/sierra.css";
// SeatGeek-specific overrides (e.g. always-visible carousel scrollbar)
import "./styles.css";

const buttonStyle = {
    display: "block",
    width: "100%",
    padding: "0.75rem 1rem",
    backgroundColor: "#1a1a1a",
    color: "#ffffff",
    textAlign: "center" as const,
    borderRadius: "624rem",
    textDecoration: "none",
    fontWeight: 500,
    fontSize: "0.95rem",
    boxSizing: "border-box" as const,
    cursor: "pointer",
    border: "none",
};

// --- Ticket Link Attachment ---

type TicketLinkPayload = {
    type: "ticket-link";
    url: string;
    label: string;
};

const ticketLinkAttachment = reactDeclaration<TicketLinkPayload>({
    type: "ticket-link",
    name: "Ticket Link",
    description: "A button that links to the user's tickets",
    schema: `{
    url: string;
    label: string;
}`,
    renderPreview: data => {
        const label = data?.label ?? "View tickets";
        return <div style={buttonStyle}>{label}</div>;
    },
    render: data => {
        return (
            <a href={data.url} target="_blank" rel="noopener noreferrer" style={buttonStyle}>
                {data.label}
            </a>
        );
    },
});

// --- Escalation Selector Attachment ---

type EscalationOption = {
    id: string;
    label: string;
};

type EscalationSelectorPayload = {
    type: "escalation-selector";
    options: EscalationOption[];
};

function EscalationSelector({
    data,
    opts,
}: {
    data: EscalationSelectorPayload;
    opts: AttachmentHandlerOpts;
}) {
    const [selected, setSelected] = useState<string | null>(null);

    if (!opts.isLastMessage || selected) {
        return (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {data.options.map(opt => (
                    <div
                        key={opt.id}
                        style={{
                            ...buttonStyle,
                            opacity: selected === opt.id || !selected ? 1 : 0.4,
                            cursor: "default",
                        }}
                    >
                        {opt.label}
                    </div>
                ))}
            </div>
        );
    }

    const canClick = opts.canSendMessage;

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {data.options.map(opt => (
                <button
                    key={opt.id}
                    style={{
                        ...buttonStyle,
                        opacity: canClick ? 1 : 0.5,
                        cursor: canClick ? "pointer" : "default",
                    }}
                    disabled={!canClick}
                    onClick={() => {
                        if (!canClick) {
                            return;
                        }
                        setSelected(opt.id);
                        opts.sendMessage(`I'd like to ${opt.label.toLowerCase()}`);
                    }}
                >
                    {opt.label}
                </button>
            ))}
        </div>
    );
}

const escalationSelectorAttachment = reactDeclaration<EscalationSelectorPayload>({
    type: "escalation-selector",
    name: "Escalation Selector",
    description: "Buttons for selecting an escalation type",
    schema: `{
    options: { id: string; label: string; }[];
}`,
    renderPreview: data => {
        const options = data?.options ?? [
            { id: "LiveTransfer", label: "Chat with an agent" },
            { id: "EmailEscalation", label: "Get help via email" },
            { id: "PhoneTransfer", label: "Call by phone" },
        ];
        return (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {options.map(opt => (
                    <div key={opt.id} style={buttonStyle}>
                        {opt.label}
                    </div>
                ))}
            </div>
        );
    },
    render: (data, opts) => {
        return <EscalationSelector data={data} opts={opts} />;
    },
});

export default defaultReactWebConfig([
    CarouselDeclaration,
    ChatImageDeclaration,
    DateTimeSelectorDeclaration,
    ticketLinkAttachment,
    escalationSelectorAttachment,
]);
