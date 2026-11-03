import {
  getVoiceToolsDeclarations,
  executeVoiceToolCall,
  VoiceToolExecutionResult,
} from './voiceTools';
import {
  getDeviceControlToolsDeclarations,
  isDeviceControlToolName,
  executeDeviceControlToolCall,
  DeviceToolExecutionResult,
} from './deviceControl';
import { addDebugLog } from './debugLogStore';

export function getAllSierraFunctionDeclarations(): any[] {
  return [
    ...getVoiceToolsDeclarations(),
    ...getDeviceControlToolsDeclarations(),
  ];
}

export function isSierraToolName(name?: string | null): boolean {
  if (!name) return false;
  if (name === 'change_voice' || name === 'list_voice_options') return true;
  return isDeviceControlToolName(name);
}

export interface UnifiedToolExecutionOutcome {
  toolName: string;
  success: boolean;
  message: string;
  requiresLiveReconnect?: boolean;
  appliedVoice?: VoiceToolExecutionResult['applied'];
  responsePayload: Record<string, any>;
  response: Record<string, any>;
}

export async function executeSierraToolCall(
  toolName: string,
  args: Record<string, any> = {},
): Promise<UnifiedToolExecutionOutcome> {
  addDebugLog('ToolRouter:Dispatch', `Dispatching tool="${toolName}" args=${JSON.stringify(args)}`);

  if (toolName === 'change_voice' || toolName === 'list_voice_options') {
    const res: VoiceToolExecutionResult = executeVoiceToolCall(toolName, args);
    const payload = {
      success: res.success,
      message: res.message,
      ...(res.applied ? { applied: res.applied } : {}),
      ...(res.error ? { error: res.error } : {}),
      ...(res.errors ? { errors: res.errors } : {}),
      ...(res.closestMatches ? { closestMatches: res.closestMatches } : {}),
      ...(res.availableOptions ? { availableOptions: res.availableOptions } : {}),
    };
    return {
      toolName,
      success: res.success,
      message: res.message,
      requiresLiveReconnect: Boolean(res.requiresLiveReconnect),
      appliedVoice: res.applied,
      responsePayload: payload,
      response: payload,
    };
  }

  if (isDeviceControlToolName(toolName)) {
    const res: DeviceToolExecutionResult = await executeDeviceControlToolCall(toolName, args);
    const payload = {
      ...(res.data || {}),
      success: res.success,
      message: res.message,
      ...(res.requiresConfirmation ? { requiresConfirmation: true, confirmationPrompt: res.confirmationPrompt } : {}),
      ...(res.capabilityDisabled ? { capabilityDisabled: true } : {}),
      ...(res.permissionDenied ? { permissionDenied: true } : {}),
      ...(res.data ? { data: res.data } : {}),
      ...(res.error ? { error: res.error } : {}),
    };
    return {
      toolName,
      success: res.success,
      message: res.message,
      responsePayload: payload,
      response: payload,
    };
  }

  const unknownMsg = `Unsupported tool "${toolName}".`;
  addDebugLog('ToolRouter:Error', unknownMsg);
  const errPayload = {
    success: false,
    error: unknownMsg,
  };
  return {
    toolName,
    success: false,
    message: unknownMsg,
    responsePayload: errPayload,
    response: errPayload,
  };
}
