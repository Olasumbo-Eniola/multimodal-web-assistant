import { IconButton } from './IconButton';
import { MicrophoneIcon } from './Icons';

interface MicrophoneButtonProps {
  className?: string;
  descriptionId: string;
}

export function MicrophoneButton({
  className = '',
  descriptionId,
}: MicrophoneButtonProps) {
  return (
    <IconButton
      className={className}
      label="Use microphone (not available yet)"
      aria-describedby={descriptionId}
      disabled
    >
      <MicrophoneIcon />
    </IconButton>
  );
}
