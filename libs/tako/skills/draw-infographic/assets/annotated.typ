#import "/.tako/tako.typ": *
#show: figure

#annotated(
  picture: rect(width: 300pt, height: 220pt, radius: 28pt, fill: kinds.system.fill, stroke: 2pt + kinds.system.stroke),
  notes: (
    (side: "left", x: 0.1, y: 0.2, name: [Entrance], note: [takes events from Discord]),
    (side: "left", x: 0.3, y: 0.8, name: [Gate], note: [drops duplicates]),
    (side: "right", x: 0.9, y: 0.35, name: [Writer], note: [14.8 rows each]),
  ),
)
