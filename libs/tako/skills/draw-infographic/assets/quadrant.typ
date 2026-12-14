#import "/.tako/tako.typ": *
#show: figure

#quadrant(
  x-axis: (name: [effort], low: [small], high: [large]),
  y-axis: (name: [effect], low: [small], high: [large]),
  points: (
    (x: 0.2, y: 0.8, label: [fewer indexes], kind: "amount", hero: true),
    (x: 0.75, y: 0.7, label: [move to R2], kind: "data"),
    (x: 0.3, y: 0.25, label: [do nothing], kind: "outside"),
  ),
)
