#import "/.tako/tako.typ": figure
#import "/.tako/charts.typ": *
#show: figure

#stacked(
  labels: ("now", "fewer indexes"),
  series: (
    (name: "message", values: (10, 6)),
    (name: "phrase_use", values: (4, 2)),
  ),
)
