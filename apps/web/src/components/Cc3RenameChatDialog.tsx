// CC3: rename a chat from the sidebar. The sidebar mounts this only while a chat is being renamed.
import { useState } from "react";
import { useGT } from "gt-react";

import { Button } from "./ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";

const MAX_TITLE_LENGTH = 120;

export function Cc3RenameChatDialog(props: {
  readonly initialTitle: string;
  readonly onSubmit: (title: string) => void;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const [title, setTitle] = useState(props.initialTitle);
  const trimmed = title.trim().slice(0, MAX_TITLE_LENGTH);

  const submit = () => {
    if (trimmed.length === 0) return;
    props.onSubmit(trimmed);
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : props.onCancel())}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{gt("Rename chat")}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <Input
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-label={gt("Chat name")}
            />
          </form>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={props.onCancel}>
            {gt("Cancel")}
          </Button>
          <Button disabled={trimmed.length === 0} onClick={submit}>
            {gt("Rename")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
