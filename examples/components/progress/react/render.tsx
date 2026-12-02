import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@bevelo/react/progress"

function Example() {
  return (
    <Progress value={18}>
      <ProgressLabel>Battery</ProgressLabel>
      <ProgressValue>
        {(state) =>
          state.status === "complete" ? "Charged" : `${state.text} charged`
        }
      </ProgressValue>
      <ProgressTrack render={<span />}>
        <ProgressIndicator
          render={(props, state) => (
            <div
              {...props}
              data-variant={
                (state.percent ?? 0) < 20 ? "destructive" : undefined
              }
            />
          )}
        />
      </ProgressTrack>
    </Progress>
  )
}

export { Example }
