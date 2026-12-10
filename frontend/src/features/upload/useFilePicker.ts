import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'

/** Hidden <input type="file"> + drag-and-drop handlers for one audio file. */
export function useFilePicker(onPick: (file: File) => void) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  return {
    inputRef,
    dragging,
    open: () => inputRef.current?.click(),
    inputProps: {
      ref: inputRef,
      type: 'file' as const,
      hidden: true,
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = '' // allow picking the same file again
        if (file) onPick(file)
      },
    },
    dropProps: {
      onDragOver: (e: DragEvent) => {
        e.preventDefault()
        setDragging(true)
      },
      onDragLeave: () => setDragging(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (file) onPick(file)
      },
    },
  }
}
