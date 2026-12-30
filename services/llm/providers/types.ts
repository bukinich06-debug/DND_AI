export interface ILlmToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ILlmMessage {
  role: string;
  content?: string | null;
  tool_calls?: ILlmToolCall[];
  tool_call_id?: string;
  name?: string;
  /** Причина завершения ответа модели (choice.finish_reason). Передаётся при DEBUG_TURN_TRACE=true. */
  finishReason?: string | null;
}

export interface ISendChatParams {
  messages: ILlmMessage[];
  temperature: number;
  tools?: unknown[];
}
