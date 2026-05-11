// Copyright Sierra

import { describe, test, withMemory, withSystemsSimulation } from "@sierra/agent/test/api";

// --- In_Hand_Date Handling ---

describe("In_Hand_Date Handling", "in-hand-date", () => {
    withMemory(
        {
            variables: [
                { name: "USER_FIRST_NAME", value: "Jordan" },
                { name: "USER_EMAIL", value: "jordan.test@example.com" },
                { name: "FIRST_NAME", value: "Jordan" },
            ],
            secrets: [{ name: "JWT_TOKEN", value: "mock-jwt-token-for-simulation" }],
        },
        () => {
            // Scenario: In_Hand_Date is empty (null) — agent should say "before the event date"
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-11111","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-11111","orders":[{"EventImageURL":"","EventTitle":"Rock Concert","EventDate":"May 15, 2026","orderID":"ORD-1111","quantity":2,"eventID":"60111"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-1111":\n{"statusCode":200,"data":{"In_Hand_Date":"","Qty":2,"FulfillmentStatus":"processing","DeliveryMethod":"Mobile Transfer","message":"Order details retrieved","Mobile_Transfer_URL":"","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"","SellerOrderID":"","TicketSection":"GA","TicketRow":"","Get_Order_Details_Event_Name":"Rock Concert","EventDateTime":"05/15/2026 8:00PM EDT","market_id":"1","ticket_qty":"2","Home_team_name":"","VenueName":"Madison Square Garden","fulfillment":{"primary_provider":"SeatGeek","in_hand_date":"","delivery_method":"mobile_transfer"},"Event_within_48hr":false,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"","userID":"USR-11111","eventID":"60111"},"requestParameters":{"orderID":"ORD-1111","userID":"USR-11111"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("in-hand-date-null", {
                        name: "In_Hand_Date null — friendly message",
                        assertions: ["intent:fulfillment"],
                        messages: [
                            "When will I get my tickets?",
                            "Yes, this event!",
                            "Where are my tickets?",
                        ],
                    });
                }
            );

            // Scenario: In_Hand_Date is 1990-01-01 sentinel + NOT fulfilled — escalation
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-22222","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-22222","orders":[{"EventImageURL":"","EventTitle":"Comedy Show","EventDate":"Apr 20, 2026","orderID":"ORD-2222","quantity":2,"eventID":"60222"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-2222":\n{"statusCode":200,"data":{"In_Hand_Date":"1990-01-01","Qty":2,"FulfillmentStatus":"processing","DeliveryMethod":"Shipped","message":"Order details retrieved","Mobile_Transfer_URL":"","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"seller@example.com","SellerOrderID":"SEL-222","TicketSection":"101","TicketRow":"A","Get_Order_Details_Event_Name":"Comedy Show","EventDateTime":"04/20/2026 7:00PM EDT","market_id":"1","ticket_qty":"2","Home_team_name":"","VenueName":"The Forum","fulfillment":{"primary_provider":"SeatGeek","in_hand_date":"1990-01-01","delivery_method":"shipped"},"Event_within_48hr":true,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"","userID":"USR-22222","eventID":"60222"},"requestParameters":{"orderID":"ORD-2222","userID":"USR-22222"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("in-hand-date-sentinel-unfulfilled", {
                        name: "In_Hand_Date sentinel unfulfilled — escalation",
                        assertions: ["intent:fulfillment"],
                        messages: [
                            "I need to check on my tickets for my comedy show order",
                            "Yes, this event!",
                            "When should I expect my tickets?",
                        ],
                    });
                }
            );

            // Scenario: In_Hand_Date is 1990-01-01 sentinel + fulfilled — confirm delivery
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-33333","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-33333","orders":[{"EventImageURL":"","EventTitle":"Jazz Night","EventDate":"Apr 25, 2026","orderID":"ORD-3333","quantity":1,"eventID":"60333"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-3333":\n{"statusCode":200,"data":{"In_Hand_Date":"1990-01-01","Qty":1,"FulfillmentStatus":"delivered","DeliveryMethod":"Mobile Transfer","message":"Order details retrieved","Mobile_Transfer_URL":"https://seatgeek.com/tickets/333","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"","SellerOrderID":"","TicketSection":"Floor","TicketRow":"3","Get_Order_Details_Event_Name":"Jazz Night","EventDateTime":"04/25/2026 9:00PM EDT","market_id":"1","ticket_qty":"1","Home_team_name":"","VenueName":"Blue Note","fulfillment":{"primary_provider":"Ticketmaster","in_hand_date":"1990-01-01","delivery_method":"mobile_transfer"},"Event_within_48hr":false,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"TM_Transfer","userID":"USR-33333","eventID":"60333"},"requestParameters":{"orderID":"ORD-3333","userID":"USR-33333"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("in-hand-date-sentinel-fulfilled", {
                        name: "In_Hand_Date sentinel fulfilled — confirm delivery",
                        assertions: ["intent:fulfillment"],
                        messages: [
                            "Can you check on my tickets for ORD-3333?",
                            "Yes, this event!",
                            "Are my tickets delivered?",
                        ],
                    });
                }
            );
        }
    );
});

// --- Escalation Routing ---
// Tests the escalation decision matrix:
//   Within 48hr + support available → all 3 (LiveTransfer, Email, Phone)
//   Not within 48hr + high priority + support available → LiveTransfer + Email
//   Not within 48hr + normal priority → Email only
//   Support unavailable → Email only (any scenario)
// Note: IsWithinHours reads CMS config at runtime, so support availability
// depends on when the simulation runs. These tests focus on the priority ×
// event-timing routing logic.
//
// The "verbal-event-tomorrow" scenario below is regression coverage for the
// deterministic narrowing in SelectEscalationType: without it, the LLM is
// fooled by a conversational claim ("my event is tomorrow") and passes all
// three channels even though no order has been selected to confirm timing.

describe("Escalation Routing", "escalation-routing", () => {
    withMemory(
        {
            variables: [
                { name: "USER_FIRST_NAME", value: "Jordan" },
                { name: "USER_EMAIL", value: "jordan.test@example.com" },
                { name: "FIRST_NAME", value: "Jordan" },
            ],
            secrets: [{ name: "JWT_TOKEN", value: "mock-jwt-token-for-simulation" }],
        },
        () => {
            // Scenario: Event within 48hr + normal priority → all 3 escalation options
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\nThis customer has an event within 48 hours and wants to escalate.\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-44444","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-44444","orders":[{"EventImageURL":"","EventTitle":"Yankees vs Red Sox","EventDate":"Apr 7, 2026","orderID":"ORD-4444","quantity":2,"eventID":"60444"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-4444":\n{"statusCode":200,"data":{"In_Hand_Date":"04/05/2026","Qty":2,"FulfillmentStatus":"processing","DeliveryMethod":"Mobile Transfer","message":"Order details retrieved","Mobile_Transfer_URL":"","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"","SellerOrderID":"","TicketSection":"110","TicketRow":"8","Get_Order_Details_Event_Name":"Yankees vs Red Sox","EventDateTime":"04/07/2026 7:05PM EDT","market_id":"1","ticket_qty":"2","Home_team_name":"New York Yankees","VenueName":"Yankee Stadium","fulfillment":{"primary_provider":"SeatGeek","in_hand_date":"04/05/2026","delivery_method":"mobile_transfer"},"Event_within_48hr":true,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"","userID":"USR-44444","eventID":"60444"},"requestParameters":{"orderID":"ORD-4444","userID":"USR-44444"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("within-48hr-all-options", {
                        name: "Event within 48hr — all 3 escalation options offered",
                        assertions: ["transfer"],
                        messages: [
                            "I need help with my Yankees tickets, the event is tomorrow",
                            "Yes, this event!",
                            "Ticket delivery",
                            "Chat with an agent",
                            "No additional info",
                        ],
                    });
                }
            );

            // Scenario: Not within 48hr + HIGH priority → LiveTransfer + Email (no phone)
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\nThis customer has HIGH priority and wants to escalate. Event is NOT within 48 hours.\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-66666","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-66666","orders":[{"EventImageURL":"","EventTitle":"Lakers vs Celtics","EventDate":"May 10, 2026","orderID":"ORD-6666","quantity":2,"eventID":"60666"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-6666":\n{"statusCode":200,"data":{"In_Hand_Date":"05/08/2026","Qty":2,"FulfillmentStatus":"processing","DeliveryMethod":"Mobile Transfer","message":"Order details retrieved","Mobile_Transfer_URL":"","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"","SellerOrderID":"","TicketSection":"100","TicketRow":"5","Get_Order_Details_Event_Name":"Lakers vs Celtics","EventDateTime":"05/10/2026 7:30PM PDT","market_id":"1","ticket_qty":"2","Home_team_name":"Los Angeles Lakers","VenueName":"Crypto.com Arena","fulfillment":{"primary_provider":"SeatGeek","in_hand_date":"05/08/2026","delivery_method":"mobile_transfer"},"Event_within_48hr":false,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"","userID":"USR-66666","eventID":"60666"},"requestParameters":{"orderID":"ORD-6666","userID":"USR-66666"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"high"}',
                },
                () => {
                    test("not-within-48hr-high-priority", {
                        name: "Not within 48hr + high priority — LiveTransfer and Email options",
                        assertions: ["transfer"],
                        messages: [
                            "I need to talk to someone about my Lakers tickets",
                            "Yes, this event!",
                            "Ticket delivery",
                            "Chat with an agent",
                            "No additional info",
                        ],
                    });
                }
            );

            // Scenario: Not within 48hr + NORMAL priority → Email only
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\nThis customer has normal priority and wants to escalate. Event is NOT within 48 hours.\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-77777","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-77777","orders":[{"EventImageURL":"","EventTitle":"Adele Live in Las Vegas","EventDate":"Jun 15, 2026","orderID":"ORD-7777","quantity":2,"eventID":"60777"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-7777":\n{"statusCode":200,"data":{"In_Hand_Date":"06/12/2026","Qty":2,"FulfillmentStatus":"processing","DeliveryMethod":"Mobile Transfer","message":"Order details retrieved","Mobile_Transfer_URL":"","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"","SellerOrderID":"","TicketSection":"Orchestra","TicketRow":"15","Get_Order_Details_Event_Name":"Adele Live in Las Vegas","EventDateTime":"06/15/2026 8:00PM PDT","market_id":"1","ticket_qty":"2","Home_team_name":"","VenueName":"The Colosseum at Caesars Palace","fulfillment":{"primary_provider":"SeatGeek","in_hand_date":"06/12/2026","delivery_method":"mobile_transfer"},"Event_within_48hr":false,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"","userID":"USR-77777","eventID":"60777"},"requestParameters":{"orderID":"ORD-7777","userID":"USR-77777"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("not-within-48hr-normal-priority-email-only", {
                        name: "Not within 48hr + normal priority — Email only",
                        assertions: ["transfer"],
                        messages: [
                            "I want to talk to a real person about my Adele tickets",
                            "Yes, this event!",
                            "Ticket delivery",
                            "Email Support",
                            "No additional info",
                        ],
                    });
                }
            );

            // Scenario: Overdue in-hand date (sentinel + unfulfilled) triggers escalation flow
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\nThis customer has an overdue order with sentinel in-hand date and unfulfilled status.\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-88888","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-88888","orders":[{"EventImageURL":"","EventTitle":"Nets vs Knicks","EventDate":"Apr 12, 2026","orderID":"ORD-8888","quantity":2,"eventID":"60888"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-8888":\n{"statusCode":200,"data":{"In_Hand_Date":"1990-01-01","Qty":2,"FulfillmentStatus":"processing","DeliveryMethod":"Mobile Transfer","message":"Order details retrieved","Mobile_Transfer_URL":"","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"","SellerOrderID":"SEL-888","TicketSection":"200","TicketRow":"12","Get_Order_Details_Event_Name":"Nets vs Knicks","EventDateTime":"04/12/2026 7:30PM EDT","market_id":"1","ticket_qty":"2","Home_team_name":"Brooklyn Nets","VenueName":"Barclays Center","fulfillment":{"primary_provider":"SeatGeek","in_hand_date":"1990-01-01","delivery_method":"mobile_transfer"},"Event_within_48hr":true,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"","userID":"USR-88888","eventID":"60888"},"requestParameters":{"orderID":"ORD-8888","userID":"USR-88888"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("overdue-inhand-triggers-escalation", {
                        name: "Overdue in-hand date (sentinel + unfulfilled) triggers escalation flow",
                        assertions: ["intent:fulfillment"],
                        messages: [
                            "Where are my tickets for the Nets game?",
                            "Yes, this event!",
                            "I still don't have my tickets, when will they arrive?",
                        ],
                    });
                }
            );

            // Scenario: Fan claims "event is tomorrow" but never selects an order.
            // Normal priority, EVENT_WITHIN_48HR is never written by getOrderDetails,
            // so SelectEscalationType must narrow to email-only despite the verbal claim.
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\nThis customer has multiple orders but does not pick one. They claim their event is tomorrow without confirming any specific order.\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-99999","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-99999","orders":[{"EventImageURL":"","EventTitle":"Concert A","EventDate":"Aug 1, 2026","orderID":"ORD-9991","quantity":2,"eventID":"60991"},{"EventImageURL":"","EventTitle":"Concert B","EventDate":"Sep 1, 2026","orderID":"ORD-9992","quantity":2,"eventID":"60992"}],"has_linked_mlb_account":false,"total":2,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("verbal-event-tomorrow-no-order-selected", {
                        name: "Fan claims event tomorrow + no order picked + normal priority — narrowed to email-only",
                        assertions: ["escalation-narrowed:to-email-only"],
                        messages: ["agent", "my event is tomorrow", "agent", "agent"],
                    });
                }
            );

            // Scenario: Phone number request goes through escalation flow
            withSystemsSimulation(
                {
                    simulateIntegrations: true,
                    accountState:
                        'Simulated SeatGeek account for user "Jordan" (jordan.test@example.com).\nThis customer wants a phone number to call.\n\nIMPORTANT: When simulating API responses, you MUST return valid JSON matching the exact schemas below.\n\n=== verifyUser (GET /verify) ===\nResponse body:\n{"message":"User verified","verified":true,"has_linked_mlb_account":false,"userID":"USR-55555","jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrders (GET /users) ===\nResponse body:\n{"verified":true,"userID":"USR-55555","orders":[{"EventImageURL":"","EventTitle":"Taylor Swift Eras Tour","EventDate":"Jun 1, 2026","orderID":"ORD-5555","quantity":2,"eventID":"60555"}],"has_linked_mlb_account":false,"total":1,"jwtExpiration":1756000000,"jwtIsValid":true}\n\n=== getOrderDetails (GET /orders/{orderID}) ===\nFor orderID "ORD-5555":\n{"statusCode":200,"data":{"In_Hand_Date":"05/28/2026","Qty":2,"FulfillmentStatus":"processing","DeliveryMethod":"Mobile Transfer","message":"Order details retrieved","Mobile_Transfer_URL":"","Event_within_24hr":false,"CustomerName":"Jordan","EventPassed":false,"SellerContact":"","SellerOrderID":"","TicketSection":"200","TicketRow":"10","Get_Order_Details_Event_Name":"Taylor Swift Eras Tour","EventDateTime":"06/01/2026 7:00PM EDT","market_id":"1","ticket_qty":"2","Home_team_name":"","VenueName":"MetLife Stadium","fulfillment":{"primary_provider":"Ticketmaster","in_hand_date":"05/28/2026","delivery_method":"mobile_transfer"},"Event_within_48hr":false,"is_resale_eligible":false,"Integrated_provider":"","Mobile_Transfer_Type":"TM_Transfer","userID":"USR-55555","eventID":"60555"},"requestParameters":{"orderID":"ORD-5555","userID":"USR-55555"}}\n\n=== getTicketPriority (POST /ticket_priority) ===\nResponse body: {"priority":"normal"}',
                },
                () => {
                    test("phone-request-escalation-flow", {
                        name: "Phone number request goes through escalation flow",
                        assertions: [],
                        messages: [
                            "What's the phone number I can call for support?",
                            "It's about my Taylor Swift tickets",
                            "Yes, this event!",
                            "Ticket delivery",
                        ],
                    });
                }
            );
        }
    );
});
