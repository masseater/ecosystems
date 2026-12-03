import type {
  AgentInput,
  ArtifactInput,
  AskUserQuestionInput,
  BashInput,
  ClaudeDesignInput,
  CronCreateInput,
  CronDeleteInput,
  CronListInput,
  EnterPlanModeInput,
  EnterWorktreeInput,
  ExitPlanModeInput,
  ExitWorktreeInput,
  FileEditInput,
  FileReadInput,
  FileWriteInput,
  GlobInput,
  GrepInput,
  ListMcpResourcesInput,
  MonitorInput,
  NotebookEditInput,
  OfferChromeSetupInput,
  ProjectsInput,
  ProposeSkillsInput,
  PushNotificationInput,
  ReadMcpResourceDirInput,
  ReadMcpResourceInput,
  ReadNotificationsInput,
  RemoteTriggerInput,
  ReportFindingsInput,
  ScheduleWakeupInput,
  SendFeedbackInput,
  ShowOnboardingRolePickerInput,
  TaskCreateInput,
  TaskGetInput,
  TaskListInput,
  TaskStopInput,
  TaskUpdateInput,
  TodoWriteInput,
  WebFetchInput,
  WebSearchInput,
  WorkflowInput,
} from "@anthropic-ai/claude-agent-sdk/sdk-tools";

/**
 * The input of each built-in tool, keyed by the name a hook matcher uses. Add an MCP tool's
 * input by augmenting this interface with `declare module "@r_masseater/cc-effect-hooks"`.
 */
export interface ToolInputs {
  Agent: AgentInput;
  Artifact: ArtifactInput;
  AskUserQuestion: AskUserQuestionInput;
  Bash: BashInput;
  ClaudeDesign: ClaudeDesignInput;
  CronCreate: CronCreateInput;
  CronDelete: CronDeleteInput;
  CronList: CronListInput;
  Edit: FileEditInput;
  EnterPlanMode: EnterPlanModeInput;
  EnterWorktree: EnterWorktreeInput;
  ExitPlanMode: ExitPlanModeInput;
  ExitWorktree: ExitWorktreeInput;
  Glob: GlobInput;
  Grep: GrepInput;
  ListMcpResourcesTool: ListMcpResourcesInput;
  Monitor: MonitorInput;
  NotebookEdit: NotebookEditInput;
  OfferChromeSetup: OfferChromeSetupInput;
  Projects: ProjectsInput;
  PushNotification: PushNotificationInput;
  Read: FileReadInput;
  ReadMcpResourceDirTool: ReadMcpResourceDirInput;
  ReadMcpResourceTool: ReadMcpResourceInput;
  ReadNotifications: ReadNotificationsInput;
  RemoteTrigger: RemoteTriggerInput;
  ReportFindings: ReportFindingsInput;
  ScheduleWakeup: ScheduleWakeupInput;
  SendFeedback: SendFeedbackInput;
  ShowOnboardingRolePicker: ShowOnboardingRolePickerInput;
  TaskCreate: TaskCreateInput;
  TaskGet: TaskGetInput;
  TaskList: TaskListInput;
  TaskStop: TaskStopInput;
  TaskUpdate: TaskUpdateInput;
  TodoWrite: TodoWriteInput;
  WebFetch: WebFetchInput;
  WebSearch: WebSearchInput;
  Workflow: WorkflowInput;
  Write: FileWriteInput;
  propose_skills: ProposeSkillsInput;
}

/** A tool name a hook can match: a built-in tool, or an MCP tool by its full name. */
export type ToolName = keyof ToolInputs | `mcp__${string}`;

/** The input of the named tool; an MCP tool not added to `ToolInputs` gets a plain object. */
export type ToolInput<Name extends ToolName> = Name extends keyof ToolInputs
  ? ToolInputs[Name]
  : Readonly<Record<string, unknown>>;
