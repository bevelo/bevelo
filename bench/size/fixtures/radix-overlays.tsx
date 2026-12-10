// Radix dialog and popover together, for comparison with the shared Bevelo overlay pair.

import { Close as DialogClose, Content as DialogContent, Description, Overlay, Portal as DialogPortal, Root as DialogRoot, Title, Trigger as DialogTrigger } from "@radix-ui/react-dialog";
import { Arrow, Close as PopoverClose, Content as PopoverContent, Portal as PopoverPortal, Root as PopoverRoot, Trigger as PopoverTrigger } from "@radix-ui/react-popover";

export const probe = [
  DialogRoot,
  DialogTrigger,
  DialogPortal,
  Overlay,
  DialogContent,
  Title,
  Description,
  DialogClose,
  PopoverRoot,
  PopoverTrigger,
  PopoverPortal,
  PopoverContent,
  Arrow,
  PopoverClose,
];
