import { CopyPromptButton, CopyPromptDialog, HeaderCopyPrompt } from "@/components/copy-prompt";

export function CopyPrompt({ className }: { className?: string | undefined }) {
  return <CopyPromptButton className={className}>Copy Prompt</CopyPromptButton>;
}

export { CopyPromptButton, CopyPromptDialog, HeaderCopyPrompt };
