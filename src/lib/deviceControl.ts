import { Capacitor, registerPlugin } from '@capacitor/core';
import { addDebugLog } from './debugLogStore';

export type DeviceCapabilityId =
  | 'open_app'
  | 'find_contact'
  | 'make_call'
  | 'send_text'
  | 'block_number'
  | 'open_maps'
  | 'add_calendar_event'
  | 'find_calendar_events'
  | 'set_alarm'
  | 'set_timer'
  | 'create_reminder';

export type PermissionStatusValue = 'granted' | 'denied' | 'prompt' | 'not_required' | 'unavailable';

export interface DeviceCapabilityMetadata {
  id: DeviceCapabilityId;
  label: string;
  description: string;
  requiresConfirmation: boolean;
  requiredPermissionGroup: 'none' | 'contacts' | 'phone' | 'sms' | 'call_screening' | 'calendar' | 'alarm';
  permissionLabel: string;
  rationale: string;
}

export const DEVICE_CAPABILITIES: DeviceCapabilityMetadata[] = [
  {
    id: 'open_app',
    label: 'Open Installed Apps',
    description: 'Launch installed Android applications by spoken name or package ID.',
    requiresConfirmation: false,
    requiredPermissionGroup: 'none',
    permissionLabel: 'Package Queries (Manifest)',
    rationale: 'Uses Android PackageManager launcher intents to find and open apps you ask for.',
  },
  {
    id: 'find_contact',
    label: 'Find Contacts',
    description: 'Search your phone contacts by name to look up phone numbers.',
    requiresConfirmation: false,
    requiredPermissionGroup: 'contacts',
    permissionLabel: 'READ_CONTACTS',
    rationale: 'Sierra needs Contacts permission so she can look up phone numbers when you ask to find, call, or text someone by name.',
  },
  {
    id: 'make_call',
    label: 'Make Phone Calls',
    description: 'Place phone calls after reading back the recipient and getting your confirmation (falls back to dialer if CALL_PHONE is denied).',
    requiresConfirmation: true,
    requiredPermissionGroup: 'phone',
    permissionLabel: 'CALL_PHONE',
    rationale: 'Sierra needs Phone Call permission to place calls directly after you confirm; otherwise she opens the phone dialer with the number pre-filled.',
  },
  {
    id: 'send_text',
    label: 'Send Text Messages (SMS)',
    description: 'Open your messaging app pre-filled (or send SMS directly if enabled) after reading back the message and getting your confirmation.',
    requiresConfirmation: true,
    requiredPermissionGroup: 'sms',
    permissionLabel: 'SEND_SMS (Optional for Direct Send)',
    rationale: 'By default Sierra opens your SMS app with the text pre-filled (no permission needed). Direct background SMS sending requires SEND_SMS permission.',
  },
  {
    id: 'block_number',
    label: 'Block Numbers & Call Screening',
    description: 'Screen and reject incoming calls from numbers on your local blocklist using Android CallScreeningService.',
    requiresConfirmation: true,
    requiredPermissionGroup: 'call_screening',
    permissionLabel: 'ROLE_CALL_SCREENING',
    rationale: 'Android requires granting Sierra the Call Screening Role so she can automatically reject calls from numbers you block.',
  },
  {
    id: 'open_maps',
    label: 'Open Maps & Navigation',
    description: 'Open Google Maps or your default maps app for turn-by-turn directions or place search.',
    requiresConfirmation: false,
    requiredPermissionGroup: 'none',
    permissionLabel: 'No Runtime Permission Needed',
    rationale: 'Launches Google Maps or your default map app via standard geo: and google.navigation: intents.',
  },
  {
    id: 'add_calendar_event',
    label: 'Add Calendar Events',
    description: 'Create calendar events in your device calendar after reading back the title and time for confirmation.',
    requiresConfirmation: true,
    requiredPermissionGroup: 'calendar',
    permissionLabel: 'READ_CALENDAR & WRITE_CALENDAR',
    rationale: 'Sierra needs Calendar read and write permissions to add events to your phone calendar.',
  },
  {
    id: 'find_calendar_events',
    label: 'Find Upcoming Calendar Events',
    description: 'Look up upcoming events on your device calendar.',
    requiresConfirmation: false,
    requiredPermissionGroup: 'calendar',
    permissionLabel: 'READ_CALENDAR',
    rationale: 'Sierra needs Calendar read permission to check your upcoming schedule.',
  },
  {
    id: 'set_alarm',
    label: 'Set Alarms',
    description: 'Set alarms in your phone clock app after reading back the alarm time for confirmation.',
    requiresConfirmation: true,
    requiredPermissionGroup: 'alarm',
    permissionLabel: 'SET_ALARM (Install-time)',
    rationale: 'Uses Android AlarmClock intents so alarms appear directly in your system Clock app.',
  },
  {
    id: 'set_timer',
    label: 'Set Timers',
    description: 'Start countdown timers in your phone clock app without needing confirmation.',
    requiresConfirmation: false,
    requiredPermissionGroup: 'alarm',
    permissionLabel: 'SET_ALARM (Install-time)',
    rationale: 'Uses Android AlarmClock timer intents to start countdowns in your system Clock app.',
  },
  {
    id: 'create_reminder',
    label: 'Create Reminders (Calendar Alert)',
    description: 'Create a calendar event with a reminder notification alert at the requested time after confirmation.',
    requiresConfirmation: true,
    requiredPermissionGroup: 'calendar',
    permissionLabel: 'READ_CALENDAR & WRITE_CALENDAR',
    rationale: 'Because Android has no universal reminders provider, reminders are stored as calendar events with an alert notification in your device calendar.',
  },
];

export interface DeviceCapabilitiesConfig {
  enabled: Record<DeviceCapabilityId, boolean>;
  directSmsEnabled: boolean;
}

export const STORAGE_KEY_DEVICE_CAPABILITIES = 'sierra_device_capabilities_v1';
export const STORAGE_KEY_BLOCKED_NUMBERS = 'sierra_blocked_numbers_v1';

const DEFAULT_ENABLED_MAP: Record<DeviceCapabilityId, boolean> = {
  open_app: true,
  find_contact: true,
  make_call: true,
  send_text: true,
  block_number: true,
  open_maps: true,
  add_calendar_event: true,
  find_calendar_events: true,
  set_alarm: true,
  set_timer: true,
  create_reminder: true,
};

export function getDeviceCapabilitiesConfig(): DeviceCapabilitiesConfig {
  if (typeof localStorage === 'undefined') {
    return { enabled: { ...DEFAULT_ENABLED_MAP }, directSmsEnabled: false };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DEVICE_CAPABILITIES);
    if (!raw) {
      return { enabled: { ...DEFAULT_ENABLED_MAP }, directSmsEnabled: false };
    }
    const parsed = JSON.parse(raw);
    return {
      enabled: {
        ...DEFAULT_ENABLED_MAP,
        ...(parsed?.enabled || {}),
      },
      directSmsEnabled: Boolean(parsed?.directSmsEnabled),
    };
  } catch {
    return { enabled: { ...DEFAULT_ENABLED_MAP }, directSmsEnabled: false };
  }
}

export function saveDeviceCapabilitiesConfig(config: DeviceCapabilitiesConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_DEVICE_CAPABILITIES, JSON.stringify(config));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sierra_device_capabilities_updated', { detail: config }));
    }
  } catch {
    // ignore
  }
}

export function setDeviceCapabilityEnabled(id: DeviceCapabilityId, enabled: boolean): DeviceCapabilitiesConfig {
  const current = getDeviceCapabilitiesConfig();
  const next: DeviceCapabilitiesConfig = {
    ...current,
    enabled: {
      ...current.enabled,
      [id]: enabled,
    },
  };
  saveDeviceCapabilitiesConfig(next);
  addDebugLog('DeviceControl:Setting', `Capability "${id}" set to ${enabled ? 'ENABLED' : 'DISABLED'}`);
  return next;
}

export function setDirectSmsEnabled(directSmsEnabled: boolean): DeviceCapabilitiesConfig {
  const current = getDeviceCapabilitiesConfig();
  const next: DeviceCapabilitiesConfig = {
    ...current,
    directSmsEnabled,
  };
  saveDeviceCapabilitiesConfig(next);
  addDebugLog('DeviceControl:Setting', `Direct SMS sending set to ${directSmsEnabled ? 'ENABLED' : 'DISABLED'}`);
  return next;
}

export function getLocalBlockedNumbers(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BLOCKED_NUMBERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function addLocalBlockedNumber(phoneNumber: string): string[] {
  const normalized = phoneNumber.trim();
  const current = getLocalBlockedNumbers();
  if (!normalized) return current;
  if (!current.includes(normalized)) {
    current.push(normalized);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_BLOCKED_NUMBERS, JSON.stringify(current));
      } catch {
        // ignore
      }
    }
  }
  return current;
}

export interface DevicePermissionsState {
  contacts: PermissionStatusValue;
  phone: PermissionStatusValue;
  sms: PermissionStatusValue;
  calendar: PermissionStatusValue;
  callScreeningRole: boolean;
  alarm: PermissionStatusValue;
}

export interface DeviceControlNativePlugin {
  openApp(options: { appName?: string; packageName?: string }): Promise<{
    success: boolean;
    launchedPackage?: string;
    launchedLabel?: string;
    launched?: { label: string; packageName: string };
    needsClarification?: boolean;
    matches?: { label: string; packageName: string }[];
    message?: string;
    error?: string;
  }>;
  findContact(options: { query: string }): Promise<{
    success: boolean;
    contacts?: { name: string; number: string }[];
    permissionDenied?: boolean;
    message?: string;
    error?: string;
  }>;
  makeCall(options: { phoneNumber: string; number?: string; contactName?: string; recipientName?: string }): Promise<{
    success: boolean;
    actionUsed?: 'ACTION_CALL' | 'ACTION_DIAL';
    action?: string;
    recipient?: string;
    number?: string;
    fallbackToDialer?: boolean;
    phoneNumber?: string;
    message?: string;
    error?: string;
  }>;
  sendText(options: { phoneNumber: string; number?: string; message: string; directSend?: boolean }): Promise<{
    success: boolean;
    method?: 'ACTION_SENDTO' | 'DIRECT_SMS';
    mode?: string;
    recipient?: string;
    number?: string;
    permissionDenied?: boolean;
    message?: string;
    error?: string;
  }>;
  blockNumber(options: { phoneNumber: string; number?: string; label?: string }): Promise<{
    success: boolean;
    blockedNumber?: string;
    number?: string;
    roleGranted?: boolean;
    roleHeld?: boolean;
    roleGuideMessage?: string;
    blockedList?: string[];
    message?: string;
    error?: string;
  }>;
  requestCallScreeningRole(): Promise<{
    success: boolean;
    roleGranted: boolean;
    message?: string;
  }>;
  openMaps(options: { destination: string; travelMode?: 'driving' | 'walking' | 'transit' | string }): Promise<{
    success: boolean;
    uriUsed?: string;
    destination?: string;
    travelMode?: string;
    message?: string;
    error?: string;
  }>;
  addCalendarEvent(options: {
    title: string;
    startTimeIso: string;
    endTimeIso?: string;
    description?: string;
    location?: string;
  }): Promise<{
    success: boolean;
    eventId?: number | string;
    title?: string;
    startTimeIso?: string;
    endTimeIso?: string;
    permissionDenied?: boolean;
    message?: string;
    error?: string;
  }>;
  findCalendarEvents(options: {
    query?: string;
    startTimeIso?: string;
    endTimeIso?: string;
    maxResults?: number;
  }): Promise<{
    success: boolean;
    events?: {
      id: string | number;
      title: string;
      startTimeIso: string;
      endTimeIso: string;
      location?: string;
      description?: string;
    }[];
    permissionDenied?: boolean;
    message?: string;
    error?: string;
  }>;
  setAlarm(options: { hour: number; minute: number; message?: string; label?: string }): Promise<{
    success: boolean;
    hour?: number;
    minute?: number;
    message?: string;
    error?: string;
  }>;
  setTimer(options: { durationSeconds: number; message?: string; label?: string }): Promise<{
    success: boolean;
    durationSeconds?: number;
    message?: string;
    error?: string;
  }>;
  createReminder(options: {
    title: string;
    remindAtIso: string;
    notes?: string;
    minutesBeforeAlert?: number;
  }): Promise<{
    success: boolean;
    eventId?: number | string;
    title?: string;
    remindAtIso?: string;
    storedIn?: string;
    storedInCalendar?: boolean;
    permissionDenied?: boolean;
    message?: string;
    error?: string;
  }>;
  getPermissionsStatus(): Promise<DevicePermissionsState>;
  requestCapabilityPermission(options: {
    group: 'contacts' | 'phone' | 'sms' | 'calendar' | 'call_screening' | 'alarm' | 'none';
  }): Promise<DevicePermissionsState>;
}

const NativeDeviceControl = registerPlugin<DeviceControlNativePlugin>('DeviceControl');

let testPluginOverride: Partial<DeviceControlNativePlugin> | null = null;
let testIsNativeOverride: boolean | null = null;

/**
 * Allows unit tests to inject a mock native plugin implementation.
 */
export function __setDeviceControlPluginForTests(
  mockPlugin: Partial<DeviceControlNativePlugin> | null,
  isNative: boolean | null = mockPlugin ? true : null,
): void {
  testPluginOverride = mockPlugin;
  testIsNativeOverride = isNative;
}

function isAndroidNativeAvailable(): boolean {
  if (testIsNativeOverride !== null) return testIsNativeOverride;
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function getPlugin(): Partial<DeviceControlNativePlugin> {
  if (testPluginOverride) return testPluginOverride;
  return NativeDeviceControl;
}

export async function getDevicePermissionsStatus(): Promise<DevicePermissionsState> {
  if (!isAndroidNativeAvailable()) {
    return {
      contacts: 'unavailable',
      phone: 'unavailable',
      sms: 'unavailable',
      calendar: 'unavailable',
      callScreeningRole: false,
      alarm: 'unavailable',
    };
  }
  try {
    const plugin = getPlugin();
    if (!plugin.getPermissionsStatus) {
      throw new Error('DeviceControl.getPermissionsStatus not implemented');
    }
    const status = await plugin.getPermissionsStatus();
    return status;
  } catch (err: any) {
    addDebugLog('DeviceControl:PermStatusError', err?.message || String(err));
    return {
      contacts: 'prompt',
      phone: 'prompt',
      sms: 'prompt',
      calendar: 'prompt',
      callScreeningRole: false,
      alarm: 'granted',
    };
  }
}

export async function requestDeviceCapabilityPermission(
  group: 'contacts' | 'phone' | 'sms' | 'calendar' | 'call_screening' | 'alarm' | 'none',
): Promise<DevicePermissionsState> {
  addDebugLog('DeviceControl:PermRequest', `Requesting permission for group="${group}"`);
  if (!isAndroidNativeAvailable()) {
    addDebugLog('DeviceControl:PermRequest', `Skipped: not running on Android native platform`);
    return getDevicePermissionsStatus();
  }
  try {
    const plugin = getPlugin();
    if (group === 'call_screening' && plugin.requestCallScreeningRole) {
      const roleRes = await plugin.requestCallScreeningRole();
      addDebugLog(
        'DeviceControl:CallScreeningRole',
        `Role request result: granted=${roleRes.roleGranted} (${roleRes.message || ''})`,
      );
      return await getDevicePermissionsStatus();
    }
    if (plugin.requestCapabilityPermission) {
      const res = await plugin.requestCapabilityPermission({ group });
      addDebugLog('DeviceControl:PermResult', `Updated permissions: ${JSON.stringify(res)}`);
      return res;
    }
  } catch (err: any) {
    addDebugLog('DeviceControl:PermError', `Permission request failed for ${group}: ${err?.message || String(err)}`);
  }
  return getDevicePermissionsStatus();
}

export function getDeviceControlToolsDeclarations(): any[] {
  return [
    {
      name: 'open_app',
      description:
        'Launch an installed Android app by spoken name (e.g. "Spotify", "YouTube", "Settings") or package name. Does not require confirmation. If multiple apps match, returns the matches so you can ask the user to clarify.',
      parameters: {
        type: 'OBJECT',
        properties: {
          appName: {
            type: 'STRING',
            description: 'Spoken name of the application to open (e.g., "Spotify", "Calculator").',
          },
          packageName: {
            type: 'STRING',
            description: 'Optional exact Android package name if known (e.g., "com.spotify.music").',
          },
        },
      },
    },
    {
      name: 'find_contact',
      description:
        'Search the user phone contacts by name and return matching contact names and phone numbers. Requests READ_CONTACTS permission if needed. Does not require confirmation.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: {
            type: 'STRING',
            description: 'Name or partial name of the contact to search for.',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'make_call',
      description:
        'Start a phone call to a contact or phone number. SAFETY REQUIREMENT: You MUST first read back the recipient name and phone number to the user and wait for them to say "yes" before calling this tool with confirmed=true.',
      parameters: {
        type: 'OBJECT',
        properties: {
          phoneNumber: {
            type: 'STRING',
            description: 'Phone number to dial or call.',
          },
          contactName: {
            type: 'STRING',
            description: 'Optional contact name for display and read-back.',
          },
          confirmed: {
            type: 'BOOLEAN',
            description:
              'Set to true ONLY AFTER you have read back the recipient and phone number to the user and the user explicitly confirmed ("yes").',
          },
        },
        required: ['phoneNumber'],
      },
    },
    {
      name: 'send_text',
      description:
        'Send an SMS text message to a contact or phone number (opens the default messaging app pre-filled by default, or sends directly if direct SMS is enabled in Settings). SAFETY REQUIREMENT: You MUST first read back the recipient and the message text and wait for the user to say "yes" before calling this tool with confirmed=true.',
      parameters: {
        type: 'OBJECT',
        properties: {
          phoneNumber: {
            type: 'STRING',
            description: 'Recipient phone number.',
          },
          contactName: {
            type: 'STRING',
            description: 'Optional recipient contact name.',
          },
          message: {
            type: 'STRING',
            description: 'The SMS text body to send.',
          },
          confirmed: {
            type: 'BOOLEAN',
            description:
              'Set to true ONLY AFTER you have read back the recipient and exact text message and the user explicitly confirmed ("yes").',
          },
        },
        required: ['phoneNumber', 'message'],
      },
    },
    {
      name: 'block_number',
      description:
        'Add a phone number to Sierra local call-screening blocklist using Android CallScreeningService (ROLE_CALL_SCREENING). SAFETY REQUIREMENT: You MUST first read back the phone number to block and wait for the user to say "yes" before calling this tool with confirmed=true.',
      parameters: {
        type: 'OBJECT',
        properties: {
          phoneNumber: {
            type: 'STRING',
            description: 'Phone number to block.',
          },
          label: {
            type: 'STRING',
            description: 'Optional label or reason for blocking.',
          },
          confirmed: {
            type: 'BOOLEAN',
            description:
              'Set to true ONLY AFTER you have read back the phone number to block and the user explicitly confirmed ("yes").',
          },
        },
        required: ['phoneNumber'],
      },
    },
    {
      name: 'open_maps',
      description:
        'Open the Google Maps app (or default maps app) for directions or a place search. Needs no permission and no confirmation. Works regardless of the Chat Places toggle.',
      parameters: {
        type: 'OBJECT',
        properties: {
          destination: {
            type: 'STRING',
            description: 'Destination address, business name, or search query.',
          },
          travelMode: {
            type: 'STRING',
            description: 'Optional travel mode: "driving", "walking", or "transit".',
          },
        },
        required: ['destination'],
      },
    },
    {
      name: 'add_calendar_event',
      description:
        'Create an event in the user Android calendar via CalendarContract. SAFETY REQUIREMENT: You MUST first read back the event title and time and wait for the user to say "yes" before calling this tool with confirmed=true.',
      parameters: {
        type: 'OBJECT',
        properties: {
          title: {
            type: 'STRING',
            description: 'Title of the calendar event.',
          },
          startTimeIso: {
            type: 'STRING',
            description: 'Start date/time in ISO-8601 format (e.g. "2026-04-02T14:00:00").',
          },
          endTimeIso: {
            type: 'STRING',
            description: 'Optional end date/time in ISO-8601 format (defaults to 1 hour after start).',
          },
          location: {
            type: 'STRING',
            description: 'Optional event location.',
          },
          description: {
            type: 'STRING',
            description: 'Optional event description or notes.',
          },
          confirmed: {
            type: 'BOOLEAN',
            description:
              'Set to true ONLY AFTER you have read back the event title and time to the user and they explicitly confirmed ("yes").',
          },
        },
        required: ['title', 'startTimeIso'],
      },
    },
    {
      name: 'find_calendar_events',
      description:
        'Look up upcoming events from the user Android calendar via CalendarContract. Requests READ_CALENDAR at runtime. Does not require confirmation.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: {
            type: 'STRING',
            description: 'Optional text filter for event title or description.',
          },
          startTimeIso: {
            type: 'STRING',
            description: 'Optional start range in ISO-8601 format (defaults to now).',
          },
          endTimeIso: {
            type: 'STRING',
            description: 'Optional end range in ISO-8601 format (defaults to 7 days from start).',
          },
          maxResults: {
            type: 'NUMBER',
            description: 'Optional maximum number of events to return (default 10).',
          },
        },
      },
    },
    {
      name: 'set_alarm',
      description:
        'Set an alarm in the phone Clock app via AlarmClock.ACTION_SET_ALARM. SAFETY REQUIREMENT: You MUST first read back the alarm time and label to the user and wait for them to say "yes" before calling this tool with confirmed=true.',
      parameters: {
        type: 'OBJECT',
        properties: {
          hour: {
            type: 'NUMBER',
            description: 'Hour in 24-hour format (0 to 23).',
          },
          minute: {
            type: 'NUMBER',
            description: 'Minute (0 to 59).',
          },
          message: {
            type: 'STRING',
            description: 'Optional alarm label or message.',
          },
          confirmed: {
            type: 'BOOLEAN',
            description:
              'Set to true ONLY AFTER you have read back the alarm time to the user and they explicitly confirmed ("yes").',
          },
        },
        required: ['hour', 'minute'],
      },
    },
    {
      name: 'set_timer',
      description:
        'Start a countdown timer in the phone Clock app via AlarmClock.ACTION_SET_TIMER. No confirmation is required for timers.',
      parameters: {
        type: 'OBJECT',
        properties: {
          durationSeconds: {
            type: 'NUMBER',
            description: 'Timer length in seconds (e.g., 300 for 5 minutes).',
          },
          message: {
            type: 'STRING',
            description: 'Optional timer label.',
          },
        },
        required: ['durationSeconds'],
      },
    },
    {
      name: 'create_reminder',
      description:
        'Create a reminder notification at a requested time by creating a Calendar event with a CalendarContract.Reminders alert (since Android has no universal reminders app). Tell the user honestly that the reminder lives in their calendar. SAFETY REQUIREMENT: Read back the reminder title and time and wait for "yes" before calling with confirmed=true.',
      parameters: {
        type: 'OBJECT',
        properties: {
          title: {
            type: 'STRING',
            description: 'Reminder text/title.',
          },
          remindAtIso: {
            type: 'STRING',
            description: 'Date/time for the reminder in ISO-8601 format.',
          },
          notes: {
            type: 'STRING',
            description: 'Optional notes for the reminder.',
          },
          confirmed: {
            type: 'BOOLEAN',
            description:
              'Set to true ONLY AFTER you have read back the reminder title and time to the user and they explicitly confirmed ("yes").',
          },
        },
        required: ['title', 'remindAtIso'],
      },
    },
  ];
}

export function buildDeviceControlSystemPromptSection(): string {
  const cfg = getDeviceCapabilitiesConfig();
  const enabledList = DEVICE_CAPABILITIES.filter((c) => cfg.enabled[c.id]).map((c) => c.id);
  const disabledList = DEVICE_CAPABILITIES.filter((c) => !cfg.enabled[c.id]).map((c) => c.id);

  return `ANDROID DEVICE CONTROL & HONESTY RULES:
- You have Android device control tools: \`open_app\`, \`find_contact\`, \`make_call\`, \`send_text\`, \`block_number\`, \`open_maps\`, \`add_calendar_event\`, \`find_calendar_events\`, \`set_alarm\`, \`set_timer\`, and \`create_reminder\`.
- Currently Enabled Capabilities in Settings: ${enabledList.length > 0 ? enabledList.join(', ') : 'none'}.
${disabledList.length > 0 ? `- Currently Disabled Capabilities in Settings: ${disabledList.join(', ')} (if the user asks for these, tell them plainly that the capability is currently turned off in Settings > Device Control).` : ''}
- Direct SMS setting: ${cfg.directSmsEnabled ? 'ON (uses SEND_SMS permission)' : 'OFF (opens the default messaging app with the message pre-filled)'}.
- SAFETY & CONFIRMATION RULES:
  1. For \`make_call\`, \`send_text\`, \`block_number\`, \`add_calendar_event\`, \`set_alarm\`, and \`create_reminder\`, you MUST read back the exact action, recipient/title, and time/message to the user and wait for the user to say "yes" before calling the tool with \`confirmed: true\`.
  2. \`open_app\`, \`find_contact\`, \`open_maps\`, \`find_calendar_events\`, and \`set_timer\` do NOT need confirmation—call them right away.
  3. For \`create_reminder\`, always tell the user honestly that their reminder is saved in their device Calendar with an alert notification because Android has no universal reminders app.
  4. For \`block_number\`, if Android's Call Screening Role (\`ROLE_CALL_SCREENING\`) is not yet granted, guide the user to grant it in Settings > Device Control.
- STRICT HONESTY RULE: You can ONLY perform actions that are enabled and permitted. If a permission is missing, denied, or an action fails, state it plainly and honestly. NEVER claim to have called, texted, blocked, scheduled, or opened anything unless the tool returned \`success: true\`.`;
}

export interface DeviceToolExecutionResult {
  success: boolean;
  toolName: DeviceCapabilityId;
  requiresConfirmation?: boolean;
  confirmationPrompt?: string;
  capabilityDisabled?: boolean;
  permissionDenied?: boolean;
  message: string;
  data?: Record<string, any>;
  error?: string;
}

export function isDeviceControlToolName(name: string): name is DeviceCapabilityId {
  return DEVICE_CAPABILITIES.some((c) => c.id === name);
}

export const getBlockedNumbersList = getLocalBlockedNumbers;
export const buildDeviceControlPromptSection = buildDeviceControlSystemPromptSection;

export async function executeDeviceControlToolCall(
  toolName: DeviceCapabilityId,
  rawArgs: Record<string, any> = {},
): Promise<DeviceToolExecutionResult> {
  const args = rawArgs || {};
  const resolvedPhoneNumber = String(args.phoneNumber || args.number || '').trim();
  const resolvedContactName = args.contactName || args.recipientName;
  const resolvedMessage = args.message || args.label;
  const resolvedRemindAtIso = String(args.remindAtIso || args.timeIso || '').trim();

  addDebugLog('Tool:DeviceControl:Call', `Invoked ${toolName} with args: ${JSON.stringify(args)}`);
  addDebugLog(`DeviceTool:${toolName}:Call`, `Invoked ${toolName} with args: ${JSON.stringify(args)}`);

  const config = getDeviceCapabilitiesConfig();
  const meta = DEVICE_CAPABILITIES.find((c) => c.id === toolName);

  if (!meta) {
    const msg = `Unknown device control tool "${toolName}".`;
    addDebugLog('Tool:DeviceControl:Error', msg);
    return {
      success: false,
      toolName,
      message: msg,
      error: msg,
    };
  }

  // 1. Check per-capability enable toggle
  if (!config.enabled[toolName]) {
    const msg = `The "${meta.label}" (${toolName}) capability is currently disabled in Settings > Device Control. Please enable it in Settings before I can perform this action.`;
    addDebugLog('Tool:DeviceControl:Disabled', msg);
    addDebugLog(`DeviceTool:${toolName}:Disabled`, msg);
    return {
      success: false,
      toolName,
      capabilityDisabled: true,
      message: msg,
      error: msg,
    };
  }

  // 2. Check confirmation gate for sensitive actions
  if (meta.requiresConfirmation && args.confirmed !== true) {
    let details = '';
    if (toolName === 'make_call') {
      details = `call ${resolvedContactName ? `${resolvedContactName} (${resolvedPhoneNumber})` : resolvedPhoneNumber}`;
    } else if (toolName === 'send_text') {
      details = `text ${resolvedContactName ? `${resolvedContactName} (${resolvedPhoneNumber})` : resolvedPhoneNumber} with message: "${args.message}"`;
    } else if (toolName === 'block_number') {
      details = `block phone number ${resolvedPhoneNumber}${args.label ? ` (${args.label})` : ''}`;
    } else if (toolName === 'add_calendar_event') {
      details = `create calendar event "${args.title}" at ${args.startTimeIso}`;
    } else if (toolName === 'set_alarm') {
      const hh = String(args.hour ?? 0).padStart(2, '0');
      const mm = String(args.minute ?? 0).padStart(2, '0');
      details = `set an alarm for ${hh}:${mm}${resolvedMessage ? ` ("${resolvedMessage}")` : ''}`;
    } else if (toolName === 'create_reminder') {
      details = `create a calendar reminder "${args.title}" for ${resolvedRemindAtIso}`;
    }

    const promptMsg = `CONFIRMATION REQUIRED: Do NOT claim the action is done yet. Read back to the user: "${details}" and ask them to confirm with "yes". Once they say yes, call ${toolName} again with confirmed: true.`;
    addDebugLog('Tool:DeviceControl:ConfirmGate', `${toolName} awaiting user confirmation (${details})`);
    addDebugLog(`DeviceTool:${toolName}:NeedsConfirmation`, promptMsg);
    return {
      success: false,
      toolName,
      requiresConfirmation: true,
      confirmationPrompt: promptMsg,
      message: promptMsg,
    };
  }

  // 3. Check Android native availability
  if (!isAndroidNativeAvailable()) {
    if (toolName === 'block_number') {
      const updated = addLocalBlockedNumber(resolvedPhoneNumber);
      const msg = `Added ${resolvedPhoneNumber} to the local in-app blocked numbers list (${updated.length} blocked), but Android CallScreeningService (ROLE_CALL_SCREENING) is unavailable because the app is not running on a native Android device.`;
      addDebugLog('Tool:DeviceControl:Result', msg);
      addDebugLog(`DeviceTool:${toolName}:Result`, msg);
      return {
        success: false,
        toolName,
        message: msg,
        error: msg,
        data: { blockedList: updated, roleGranted: false, roleHeld: false },
      };
    }

    const msg = `Cannot execute ${toolName} because Android native device control is only available on an Android phone/emulator.`;
    addDebugLog('Tool:DeviceControl:Unavailable', msg);
    return {
      success: false,
      toolName,
      message: msg,
      error: msg,
    };
  }

  const plugin = getPlugin();

  try {
    switch (toolName) {
      case 'open_app': {
        if (!plugin.openApp) throw new Error('Native openApp not available');
        const res = await plugin.openApp({
          appName: args.appName ? String(args.appName) : undefined,
          packageName: args.packageName ? String(args.packageName) : undefined,
        });
        if (res.needsClarification && res.matches && res.matches.length > 0) {
          const listStr = res.matches.map((m) => `${m.label} (${m.packageName})`).join(', ');
          const msg = `Multiple installed apps matched "${args.appName || args.packageName}": ${listStr}. Please ask the user which one they want to open.`;
          addDebugLog('Tool:DeviceControl:Clarify', msg);
          addDebugLog(`DeviceTool:${toolName}:Result`, msg);
          return {
            success: false,
            toolName,
            message: msg,
            data: { needsClarification: true, matches: res.matches },
          };
        }
        if (!res.success) {
          const errMsg = res.error || `Could not find or launch app "${args.appName || args.packageName}".`;
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return { success: false, toolName, message: errMsg, error: errMsg };
        }
        const okMsg = `Launched ${res.launchedLabel || res.launched?.label || args.appName || res.launchedPackage} (${res.launchedPackage || res.launched?.packageName}).`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: res,
        };
      }

      case 'find_contact': {
        if (!plugin.findContact) throw new Error('Native findContact not available');
        const res = await plugin.findContact({ query: String(args.query || '') });
        if (!res.success) {
          const errMsg =
            res.error ||
            (res.permissionDenied
              ? 'READ_CONTACTS permission was denied. Please grant Contacts permission in Settings > Device Control.'
              : `Failed to search contacts for "${args.query}".`);
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return {
            success: false,
            toolName,
            permissionDenied: Boolean(res.permissionDenied),
            message: errMsg,
            error: errMsg,
          };
        }
        const contacts = res.contacts || [];
        const okMsg =
          contacts.length > 0
            ? `Found ${contacts.length} contact(s) matching "${args.query}": ${contacts
                .map((c) => `${c.name} (${c.number})`)
                .join(', ')}.`
            : `No contacts found matching "${args.query}".`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: { contacts },
        };
      }

      case 'make_call': {
        if (!plugin.makeCall) throw new Error('Native makeCall not available');
        const res = await plugin.makeCall({
          phoneNumber: resolvedPhoneNumber,
          number: resolvedPhoneNumber,
          contactName: resolvedContactName ? String(resolvedContactName) : undefined,
        });
        if (!res.success) {
          const errMsg = res.error || `Failed to place call to ${resolvedPhoneNumber}.`;
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return { success: false, toolName, message: errMsg, error: errMsg };
        }
        const okMsg = res.fallbackToDialer
          ? `CALL_PHONE permission was not granted, so opened the phone dialer (ACTION_DIAL) with ${resolvedPhoneNumber} pre-filled.`
          : `Started phone call (ACTION_CALL) to ${resolvedContactName ? `${resolvedContactName} (${resolvedPhoneNumber})` : resolvedPhoneNumber}.`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: res,
        };
      }

      case 'send_text': {
        if (!plugin.sendText) throw new Error('Native sendText not available');
        const useDirect = Boolean(config.directSmsEnabled);
        const res = await plugin.sendText({
          phoneNumber: resolvedPhoneNumber,
          number: resolvedPhoneNumber,
          message: String(args.message || ''),
          directSend: useDirect,
        });
        if (!res.success) {
          const errMsg =
            res.error ||
            (res.permissionDenied
              ? 'SEND_SMS permission was denied for direct SMS sending.'
              : `Failed to send text to ${resolvedPhoneNumber}.`);
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return {
            success: false,
            toolName,
            permissionDenied: Boolean(res.permissionDenied),
            message: errMsg,
            error: errMsg,
          };
        }
        const modeUsed = res.mode || (res.method === 'DIRECT_SMS' || useDirect ? 'DIRECT_SMS' : 'INTENT_PREFILLED');
        const okMsg =
          modeUsed === 'DIRECT_SMS'
            ? `Sent SMS directly to ${resolvedContactName ? `${resolvedContactName} (${resolvedPhoneNumber})` : resolvedPhoneNumber}.`
            : `Opened your default messaging app (ACTION_SENDTO) addressed to ${
                resolvedContactName ? `${resolvedContactName} (${resolvedPhoneNumber})` : resolvedPhoneNumber
              } with the message pre-filled.`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: { ...res, mode: modeUsed },
        };
      }

      case 'block_number': {
        if (!plugin.blockNumber) throw new Error('Native blockNumber not available');
        const blockedList = addLocalBlockedNumber(resolvedPhoneNumber);
        const res = await plugin.blockNumber({
          phoneNumber: resolvedPhoneNumber,
          number: resolvedPhoneNumber,
          label: args.label ? String(args.label) : undefined,
        });
        if (!res.success) {
          const errMsg = res.error || `Failed to block number ${resolvedPhoneNumber}.`;
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return { success: false, toolName, message: errMsg, error: errMsg };
        }
        const roleGranted = Boolean(res.roleGranted ?? res.roleHeld);
        const okMsg = roleGranted
          ? `Added ${resolvedPhoneNumber} to the call-screening blocklist. Incoming calls from this number will be automatically rejected.`
          : `Saved ${resolvedPhoneNumber} to your local blocklist, but Sierra does not yet have Android's Call Screening role (ROLE_CALL_SCREENING). ${
              res.roleGuideMessage ||
              'Please tap "Grant Call Screening Role" in Settings > Device Control (or accept the system prompt) so Android allows Sierra to reject calls from blocked numbers.'
            }`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: { ...res, roleGranted, roleHeld: roleGranted, blockedList },
        };
      }

      case 'open_maps': {
        if (!plugin.openMaps) throw new Error('Native openMaps not available');
        const res = await plugin.openMaps({
          destination: String(args.destination || ''),
          travelMode: args.travelMode ? String(args.travelMode) : undefined,
        });
        if (!res.success) {
          const errMsg = res.error || `Failed to open Maps for "${args.destination}".`;
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return { success: false, toolName, message: errMsg, error: errMsg };
        }
        const okMsg = `Opened Maps for "${args.destination}"${args.travelMode ? ` (${args.travelMode})` : ''}.`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: res,
        };
      }

      case 'add_calendar_event': {
        if (!plugin.addCalendarEvent) throw new Error('Native addCalendarEvent not available');
        const res = await plugin.addCalendarEvent({
          title: String(args.title || ''),
          startTimeIso: String(args.startTimeIso || ''),
          endTimeIso: args.endTimeIso ? String(args.endTimeIso) : undefined,
          description: args.description ? String(args.description) : undefined,
          location: args.location ? String(args.location) : undefined,
        });
        if (!res.success) {
          const errMsg =
            res.error ||
            (res.permissionDenied
              ? 'READ_CALENDAR / WRITE_CALENDAR permission was denied. Please grant Calendar permissions in Settings > Device Control.'
              : `Failed to create calendar event "${args.title}".`);
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return {
            success: false,
            toolName,
            permissionDenied: Boolean(res.permissionDenied),
            message: errMsg,
            error: errMsg,
          };
        }
        const okMsg = `Created calendar event "${args.title}" starting at ${args.startTimeIso} (eventId=${res.eventId}).`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: res,
        };
      }

      case 'find_calendar_events': {
        if (!plugin.findCalendarEvents) throw new Error('Native findCalendarEvents not available');
        const res = await plugin.findCalendarEvents({
          query: args.query ? String(args.query) : undefined,
          startTimeIso: args.startTimeIso ? String(args.startTimeIso) : undefined,
          endTimeIso: args.endTimeIso ? String(args.endTimeIso) : undefined,
          maxResults: typeof args.maxResults === 'number' ? args.maxResults : 10,
        });
        if (!res.success) {
          const errMsg =
            res.error ||
            (res.permissionDenied
              ? 'READ_CALENDAR permission was denied. Please grant Calendar permission in Settings > Device Control.'
              : 'Failed to look up upcoming calendar events.');
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return {
            success: false,
            toolName,
            permissionDenied: Boolean(res.permissionDenied),
            message: errMsg,
            error: errMsg,
          };
        }
        const events = res.events || [];
        const okMsg =
          events.length > 0
            ? `Found ${events.length} upcoming calendar event(s): ${events
                .map((e) => `"${e.title}" at ${e.startTimeIso}`)
                .join('; ')}.`
            : 'No matching upcoming calendar events found.';
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: { events },
        };
      }

      case 'set_alarm': {
        if (!plugin.setAlarm) throw new Error('Native setAlarm not available');
        const hour = Number(args.hour ?? 0);
        const minute = Number(args.minute ?? 0);
        const res = await plugin.setAlarm({
          hour,
          minute,
          message: resolvedMessage ? String(resolvedMessage) : undefined,
        });
        if (!res.success) {
          const errMsg = res.error || `Failed to set alarm for ${hour}:${String(minute).padStart(2, '0')}.`;
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return { success: false, toolName, message: errMsg, error: errMsg };
        }
        const hh = String(hour).padStart(2, '0');
        const mm = String(minute).padStart(2, '0');
        const okMsg = `Set alarm in Clock app for ${hh}:${mm}${resolvedMessage ? ` ("${resolvedMessage}")` : ''}.`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: res,
        };
      }

      case 'set_timer': {
        if (!plugin.setTimer) throw new Error('Native setTimer not available');
        const durationSeconds = Number(args.durationSeconds ?? 0);
        const res = await plugin.setTimer({
          durationSeconds,
          message: resolvedMessage ? String(resolvedMessage) : undefined,
        });
        if (!res.success) {
          const errMsg = res.error || `Failed to start timer for ${durationSeconds} seconds.`;
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return { success: false, toolName, message: errMsg, error: errMsg };
        }
        const okMsg = `Started a timer in the Clock app for ${durationSeconds} seconds${
          resolvedMessage ? ` ("${resolvedMessage}")` : ''
        }.`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: res,
        };
      }

      case 'create_reminder': {
        if (!plugin.createReminder) throw new Error('Native createReminder not available');
        const res = await plugin.createReminder({
          title: String(args.title || ''),
          remindAtIso: resolvedRemindAtIso,
          notes: args.notes ? String(args.notes) : undefined,
          minutesBeforeAlert: typeof args.minutesBeforeAlert === 'number' ? args.minutesBeforeAlert : 0,
        });
        if (!res.success) {
          const errMsg =
            res.error ||
            (res.permissionDenied
              ? 'READ_CALENDAR / WRITE_CALENDAR permission was denied. Please grant Calendar permission in Settings > Device Control.'
              : `Failed to create calendar reminder "${args.title}".`);
          addDebugLog('Tool:DeviceControl:Error', errMsg);
          return {
            success: false,
            toolName,
            permissionDenied: Boolean(res.permissionDenied),
            message: errMsg,
            error: errMsg,
          };
        }
        const okMsg = `Created reminder "${args.title}" for ${resolvedRemindAtIso} as a Calendar event with a reminder notification in your phone's Calendar app (since Android has no universal reminders app).`;
        addDebugLog('Tool:DeviceControl:Result', okMsg);
        addDebugLog(`DeviceTool:${toolName}:Result`, okMsg);
        return {
          success: true,
          toolName,
          message: okMsg,
          data: { ...res, storedInCalendar: true },
        };
      }
    }
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    addDebugLog('Tool:DeviceControl:Exception', `${toolName} threw exception: ${errMsg}`);
    return {
      success: false,
      toolName,
      message: `Action ${toolName} failed: ${errMsg}`,
      error: errMsg,
    };
  }
}

export const executeDeviceControlTool = executeDeviceControlToolCall;
