import {
  Popover,
  PopoverArrow,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@bevelo/react"

function Example() {
  return (
    <div dir="rtl">
      <Popover>
        <PopoverTrigger>الأبعاد</PopoverTrigger>
        <PopoverContent align="start" sideOffset={8}>
          <PopoverArrow />
          <PopoverTitle>الأبعاد</PopoverTitle>
          <PopoverDescription>اضبط أبعاد الطبقة.</PopoverDescription>
        </PopoverContent>
      </Popover>
    </div>
  )
}

export { Example }
