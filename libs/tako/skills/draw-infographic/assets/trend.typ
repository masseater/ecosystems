#import "/.tako/tako.typ": figure
#import "/.tako/charts.typ": *
#show: figure

#trend(
  labels: ("Sep", "Oct", "Nov"),
  series: ((name: "commits", values: (120, 180, 260)),),
)
