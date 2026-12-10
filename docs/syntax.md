# Writing steps with Stepnote

This guide teaches the Stepnote notation by example. It's the friendly version of the
[specification](https://github.com/stepnote-dev/stepnote-spec/blob/main/stepnote.md); when the two disagree, the specification wins.

Every example here is a real block: paste it into a note in Obsidian with the plugin
enabled and it draws.

- [Your first figure](#your-first-figure)
- [Anatomy of a step line](#anatomy-of-a-step-line)
- [Directions](#directions)
- [Angles: any direction](#angles-any-direction)
- [Step size: rhythm and travel](#step-size-rhythm-and-travel)
- [Counts and rhythm](#counts-and-rhythm)
- [Weight: taps, touches, and replaces](#weight-taps-touches-and-replaces)
- [Turning](#turning)
- [Alignment in the room](#alignment-in-the-room)
- [Footwork: heel, toe, ball, flat](#footwork-heel-toe-ball-flat)
- [Body labels and notes](#body-labels-and-notes)
- [Holds and arms](#holds-and-arms)
- [Panels](#panels)
- [Lead and follow](#lead-and-follow)
- [Routines](#routines)
- [Linking to a heading](#linking-to-a-heading)
- [Patterns](#patterns)
- [Choosing a view](#choosing-a-view)
- [Comments, case, and spacing](#comments-case-and-spacing)
- [When something is wrong](#when-something-is-wrong)
- [Cheat sheet](#cheat-sheet)

## Your first figure

````markdown
```stepnote
figure: Waltz box
dance: waltz
1 LF fwd   1
2 RF side  2
3 LF close 3
4 RF back  1
5 LF side  2
6 RF close 3
```
````

Read each line left to right: *step 1, left foot, forward, on count 1*. The lines at the top
(`figure:`, `dance:`) are the **header**. Everything else is the **body**.

You can put `---` between the header and the body if you like the separation. It's optional.

## Anatomy of a step line

```
3   LF   fwd:half   Q   turn=1/8R   cbm
```

| Part | Example | Required | Meaning |
|---|---|---|---|
| Index | `3` | no | A label. If you leave it out, steps are numbered 1, 2, 3… |
| Foot | `LF` | **yes** | `LF`/`L` or `RF`/`R`: the foot that moves, always the dancer's own. |
| Direction | `fwd` | **yes** | Where the foot goes. |
| Size | `:half` | no | How far. Attached to the direction with `:`. |
| Count | `Q` | no | When. |
| Modifiers | `turn=1/8R` | no | `key=value` extras, any order. |
| Flags | `cbm` | no | Single words, any order. |

So the smallest legal step is just `LF fwd`.

## Directions

Directions are said the way dancers say them: from the moving foot's point of view.
"Side" for the right foot means to the right; for the left foot, to the left.

| Write | Also | The foot goes |
|---|---|---|
| `fwd` | `forward`, `f` | forward |
| `back` | `backward`, `bk`, `b` | back |
| `side` | `sd` | to its own side |
| `fs` | `fwd-side`, `diag-fwd`, `df` | diagonally forward and out |
| `bs` | `back-side`, `diag-back`, `db` | diagonally back and out |
| `xf` | `cross`, `cross-front` | across in front of the standing foot |
| `xb` | `cross-back` | across behind the standing foot |
| `close` | `cl` | next to the standing foot |
| `ip` | `in-place`, `replace`, `rec` | back onto the spot where this foot last was |

```stepnote
figure: Every named direction
dance: swing
size: full
---
1 LF fwd
2 RF close
3 LF fs
4 RF close
5 LF side
6 RF close
7 LF bs
8 RF close
9 LF back
10 RF close
11 LF xf
12 RF side
13 LF xb
14 RF side
```

## Angles: any direction

When a named direction isn't precise enough, write an **angle**. Angles are measured from
the dancer's facing, **clockwise**: `90deg` is always to the dancer's right, whichever foot
steps. This is the opposite convention from named directions on purpose: angles are about
the body, names are about the foot.

| Write | Means |
|---|---|
| `0deg` | straight forward (same as `fwd`) |
| `45deg` or `45R` | forward-right, 45° |
| `90deg` or `1/4R` | to the right |
| `135deg` or `3/8R` | back-right |
| `180deg` | straight back (same as `back`) |
| `-45deg` or `45L` | forward-left |
| `-90deg` or `1/4L` | to the left |
| `30deg`, `-110deg`, `22.5deg` | any angle you like |

A bare number like `45` is **not** an angle (it would be read as a count), so always add
`deg`, `°`, `L`, or `R`.

```stepnote
figure: Clock points
dance: line
size: half
---
1 RF 30deg  1 noweight
2 RF close  2 noweight
3 RF 60deg  3 noweight
4 RF close  4 noweight
5 RF 90deg  5 noweight
6 RF close  6 noweight
7 RF 120deg 7 noweight
8 RF close  8
```

> **Tip.** An angle toward the standing foot (say `90deg` on the left foot) lands on or across
> it, because it's taken literally. For crossing steps, `xf` and `xb` read better.

## Step size: rhythm and travel

Every step has a **size**, measured in strides (1 stride ≈ a normal walking step, 0.65 m).
Size is what separates a cha-cha chassé on the spot from one that travels.

| Size | Strides | Use it for |
|---|---|---|
| `tiny` | ⅛ | Cuban and samba rhythm work, barely moving |
| `small` | ¼ | Latin rhythm steps, chassés on the spot |
| `half` | ½ | Latin travelling steps; the social-dance default |
| `three-quarter` (`3q`) | ¾ | Shortened standard steps, the inside of a turn |
| `full` | 1 | A normal walk; the ballroom default |
| `long` | 1¼ | Driving or swinging steps |
| `reaching` (`reach`) | 1½ | The outside of a turn, a reaching step |
| `extended` (`lunge`) | 2 | Lunges, split weight |
| `0.6`, `1.1`, … | any | Exact amounts |

Write it on the direction, as a modifier, or as a default for the whole figure:

```
1 LF fwd:half          # on the direction
2 RF fwd size=half     # as a modifier (len= also works)
size: small            # in the header: the default for every step without one
```

If you write nothing, the dance decides: ballroom dances default to `full`; Latin and social
dances default to `half`.

```stepnote
figure: Same chassé, rhythm vs travel
dance: cha-cha
---
| On the spot
1 LF side:small 4
2 RF close      &
3 LF side:small 1
| Travelling
4 RF side:full     4
5 LF close         &
6 RF side:reaching 1
```

`close` and `ip` never travel, so a size on them is ignored (with a gentle warning).

## Counts and rhythm

Each step can carry one count.

| Write | Means | Lasts |
|---|---|---|
| `1`, `2`, `3` | on that beat | until the next numbered count |
| `4&`, `2a`, `1e` | the *and*, *a*, or *e* of that beat | until the next count |
| `&`, `a` | the *and* or *a* after the previous step | until the next count |
| `4-1` | one step held from 4 through the next 1 | the beats it covers |
| `S` | slow | 2 beats |
| `Q` | quick | 1 beat |
| *nothing* | — | 1 beat |

Holds need no special syntax: give the next step a later count. In `2` then `4`, the first
step lasts two beats. If you need an exact duration, add `beats=1.5`.

```stepnote
figure: Cha-cha basic
dance: cha-cha
timing: 2 3 4&1
---
| Forward half
1 LF fwd   2
2 RF ip    3
3 LF side  4
4 RF close &
5 LF side  1
| Back half
6 RF back  2
7 LF ip    3
8 RF side  4
9 LF close &
10 RF side 1
```

The `timing:` header is just a label shown on the drawing; durations always come from the
counts on the steps.

## Weight: taps, touches, and replaces

Normally weight moves onto the stepping foot. Two tools change that:

- **`noweight`** (or `nw`): the foot touches, points, or taps, and weight stays where it was.
  Drawn with a dashed outline.
- **`ip`**: the foot goes back to where it last was, and weight returns to it. This is how a
  rock step or replace is written. Drawn with a heavy outline.

```stepnote
figure: Rock step and touches
dance: swing
---
1 LF back  1
2 RF ip    2
3 LF side  3
4 RF close 4 noweight
```

If you step with the foot that already has the weight, you'll see warning `SN060`. That
usually means a missing `noweight` earlier.

By default the dancer starts standing on the opposite foot of the first step. Use
`weight: LF` or `weight: RF` in the header to say otherwise.

## Turning

`turn=` turns the body **after the foot lands**. Right is clockwise.

| Write | Means |
|---|---|
| `turn=1/8R` | an eighth of a turn to the right (45°) |
| `turn=1/4L` | a quarter turn to the left |
| `turn=90`, `turn=90deg`, `turn=90R` | 90° right |
| `turn=-45`, `turn=45L` | 45° left |

Later steps are measured from the new facing, so `fwd` after a turn goes the new way.

```stepnote
figure: Quarter-turn box
dance: waltz
enter: LOD
exit: W
---
1 LF fwd   1
2 RF side  2 turn=1/8R
3 LF close 3 turn=1/8R
4 RF back  1
5 LF side  2
6 RF close 3
```

Add `pivot` to label a turn on one foot.

## Alignment in the room

Ballroom alignments name directions relative to the **line of dance** (LOD), which runs
counter-clockwise around the room with the wall on your right.

| Name | Facing | Angle from LOD |
|---|---|---|
| `LOD` | along the line of dance | 0° |
| `DW` | diagonal to wall | 45° |
| `W` (`WALL`) | the wall | 90° |
| `DWC` | diagonal to wall against LOD | 135° |
| `ALOD` | against the line of dance | 180° |
| `DCC` | diagonal to centre against LOD | 225° |
| `C` (`CENTRE`) | the centre | 270° |
| `DC` | diagonal to centre | 315° |

- `enter: DW` says where the figure starts facing.
- `exit: DW` says where it should finish. The plugin checks it and warns if the steps don't
  get there.
- `align=W` on a step turns the dancer to face W (the short way) after that step.

```stepnote
figure: Turn to wall
dance: waltz
enter: DW
exit: W
---
1 LF fwd   1
2 RF side  2 align=W
3 LF close 3
```

## Footwork: heel, toe, ball, flat

Footwork says which part of the foot lands, and when.

| Write | Means |
|---|---|
| `fw=HT` | heel, then toe |
| `fw=TH` | toe, then heel |
| `fw=BF` | ball, then flat |
| `fw=F` | flat (whole foot at once) |
| `fw=T` | toe only (heel stays up) |
| `fw=H@0>T@75%` | heel at the start, toe three-quarters through the step |
| `fw=T@0>H@1.5` | toe, then heel 1.5 beats later |

If you leave it out, the plugin fills in a **natural** default for the dance (heel leads
forward in the ballroom dances, ball-flat in Latin, flat in social dances). Turn that off
with `footwork: off` in the header, or in the plugin settings.

```stepnote
figure: Walk variations
dance: foxtrot
---
1 LF fwd S                  # natural: heel, then toe
2 RF fwd S fw=F             # flat-footed
3 LF fwd S fw=H@0>T@75%     # heel lead, toe held back
4 RF fwd S fw=T@0>H@1.5     # toe lead, heel lowers late
```

In the drawing, the part that lands first is shaded darker. During playback, the heel and
toe fill in at the moment they land.

## Body labels and notes

These are shown in the step table. They don't move the feet.

| Write | Means |
|---|---|
| `cbm`, `cbmp` | contra body movement, CBM position |
| `pivot` | turn on one foot |
| `sway=L`, `sway=R` | sway |
| `rf=rise`, `rf=lower` | rise and fall |
| `hold=3` | label a held count |
| `note="free text"` | anything; quotes keep spaces |
| `x-anything=value` | your own data; ignored by the plugin |

## Holds and arms

Say how the couple holds each other once, in the header, then write it again only on the
step where it **changes**. A change lasts until another step changes it.

```stepnote
figure: Whisk and chassé from PP
dance: waltz
pos: CL
hands: L-R
---
1 LF fwd    1
2 RF side   2
3 LF xb     3  pos=PP
4 RF fwd    1
5 LF fs     2  arms=R:out
6 RF close  &  arms=R:-
7 LF side   3  pos=CL
```

| Write | Means |
|---|---|
| `pos=PP` | the couple's position: `CL` closed, `PP` promenade, `CPP` counter promenade, `OP` outside partner, `OPEN`, `SH` shadow, `FAN`, `HOCKEY`, `1H` one hand, `2H` two hands. Words work too: `pos=promenade`. |
| `hands=L-R` | which hands are joined, the lead's first: `L-R`, `R-L`, `R-R`, `L-L`, `BOTH`, `NONE` |
| `arms=R:out` | a free arm: `in` (in hold), `out`, `up`, `fwd`, `hip`, `low`. `R:-` puts it back in hold. `arms=L:up,R:out` sets both. |

In the header the same words, with `:`, give the hold before the first step: `pos: CL`,
`hands: L-R`, `arms: R:out`.

The drawing marks each step that changes something with a small label, such as **PP** at
step 3 above. The timeline gets a strip showing the position across the counts, and the
step table gets a **Hold** column that's filled in only where something changes. Turn the
labels off with `hide: hold`, or with **Hold changes** in the View menu.

The position and hand hold belong to the couple, so the follow has the same ones. Arms are
your own: the follow's are mirrored (the lead's right arm out is the follow's left arm out)
unless you write the follow's part after `=== follow`.

## Panels

A line starting with `|` names a phrase. In the **Movement by panel** view, each panel gets
its own drawing, which helps when a figure doubles back over itself (a box step). In the
other views, panel names are shown as labels.

## Lead and follow

Write the lead's part. The plugin works out the follow's part by mirroring: the other foot,
forward ↔ back, the same counts and turns. Pick a partner view in settings, or per block
with `partner: split` (side by side), `partner: overlay` (both in one drawing) or
`partner: follow` (the follow's steps only). The block toolbar's Lead / Follow / Both buttons
switch it while reading.

When mirroring is wrong for a figure, write the follow's steps yourself after `=== follow`.
Step *n* of each part is danced together, so both need the same number of steps.

```stepnote
figure: Waltz box, explicit follow
dance: waltz
partner: split
---
1 LF fwd   1
2 RF side  2
3 LF close 3
=== follow
1 RF back  1
2 LF side  2 fw=TH
3 RF close 3
```

## Routines

A routine is a list of figure links, drawn on a floor plan. Each figure starts where the
previous one ended.

```stepnote
routine: Foxtrot demo
dance: foxtrot
room: 12x8
start: 1.5,1 LOD
---
[[Slow walks]] x3
[[Corner left]]
[[Slow walks]] x2
```

- `room:` is width × depth in metres.
- `start:` is where the couple stands (metres from the bottom-left corner) and which way
  they face.
- `[[Name]]` matches a figure's `figure:` name, the note's file name (when the note has one
  figure), or a front-matter alias. `x3` repeats it.

The plugin warns when the couple's facing doesn't match the next figure's `enter:`, when a
figure doesn't finish at its `exit:`, and when the path leaves the room.

## Linking to a heading

When a note holds several figures, link one by the heading above it, the way you would link
a heading in any note:

| Link | Finds |
|---|---|
| `[[Waltz turns#Natural turn]]` | The block under `## Natural turn` in the note *Waltz turns* |
| `[[Waltz turns#Changes#LF closed change]]` | The same, where the heading sits under `## Changes` |
| `[[#Natural turn]]` | A heading in the note you are writing in |
| `[[Figures/Waltz/Waltz turns]]` | A note by its path, when two notes share a name |
| `[[Waltz turns#^rf-change]]` | The block followed by a `^rf-change` line right after its closing fence |

Plain `[[Name]]` links work as before. When a link matches more than one block (two figures
with the same name, a note with several figures, or two blocks under one heading) the first
is used and you get warning `SN088`, which lists headings you can link instead. Give each
block its own heading to pick between them.

## Patterns

A pattern joins figures into one longer figure: drawn on the movement view, split into a
panel per figure, numbered and timed straight through, and animated like any figure. Mix
links with steps of your own, in the order they are danced.

```stepnote
pattern: Box and change
dance: waltz
---
[[Waltz box]]
| Change
1 LF fwd   1
2 RF side  2
3 LF close 3
```

- Each linked figure keeps its own counts; time runs on from one figure to the next.
- `x2` repeats a link, as in routines.
- Patterns can link other patterns, and routines can link patterns.
- The checks for `enter:`, `exit:`, and dance work as in routines. Linking a block that
  links back to itself is error `SN089`.
- The graphical editor isn't offered on a pattern; edit the linked figures instead.

## Choosing a view

There are three ways to see a figure. Pick the default in **Settings → Dance Step → Step
positioning**, switch per block with the small toolbar above each figure, or set it in the
block:

| `layout:` | Name in settings | Shows |
|---|---|---|
| `progression` (also `absolute`, `movement`) | Movement (absolute) | Every step where it really lands, with travel arrows and the body's path. Best for seeing how a figure moves across the floor. |
| `panels` | Movement by panel | The same, split at each `|` panel. |
| `in-place` (also `relative`) | In place (relative) | One small diagram per step from the dancer's own view: facing up, centred on the standing foot, travel removed. Best for learning what each step *is*. |

You can also set `show: figure, timeline, table` to choose which sections appear.

The movement drawing is made of **layers**, which you can switch per block:

| Layer | What it draws |
|---|---|
| `path` | The body path: a dashed line through the midpoint between the feet. |
| `weight` | The weight line: follows the foot carrying the weight. It stays still on a tap and swings fully on a rock step. |
| `arrows` | Each foot's travel, from where it was to where it lands. |
| `numbers` | Step numbers inside the feet. |
| `counts` | Counts inside the feet. |
| `zones` | Heel and toe shading. |
| `marker` | The ball that moves during playback. |

`draw: weight, arrows` draws exactly those layers; `hide: path` leaves one out of the
defaults.

```stepnote
figure: Rock step, weight line
dance: swing
draw: weight, arrows, numbers, counts, marker
---
1 LF back  1
2 RF ip    2
3 LF side  3
4 RF close 4 noweight
```

## Comments, case, and spacing

- `#` starts a comment (at the start of a line or after a space).
- Capitals don't matter: `lf FWD` is fine.
- Extra spaces are fine, so you can line columns up.
- Blank lines are ignored.

## When something is wrong

Problems are listed under the drawing with a code, the line number, and usually a
suggestion. Errors (red) mean a step couldn't be used; warnings (amber) are hints. The
block still draws whatever it could read.

```stepnote
figure: Broken on purpose
dance: waltz
1 LF fwrd 1
2 RF side:huge 2 turn=3/4X
foo: bar
```

The full list of codes is in [§17 of the specification](https://github.com/stepnote-dev/stepnote-spec/blob/main/stepnote.md#17-diagnostics).

## Cheat sheet

```
figure: Name            dance: waltz        timing: 1 2 3       size: half
enter: DW               exit: DW            weight: RF          footwork: off
layout: in-place        partner: split      show: figure, timeline, table
draw: weight, arrows, numbers, counts     hide: marker
pos: CL                 hands: L-R          arms: R:out
---
| Panel label
1 LF fwd                   # foot + direction
2 RF side:small 2          # size, count
3 LF 45deg:half &          # angle direction
4 RF 1/8L 3 turn=1/4R      # fractional angle, turn
5 LF close 4 noweight      # tap
6 RF ip 1 fw=BF            # replace, footwork
7 LF back S cbm sway=L note="settle"
8 RF side 1 pos=PP arms=L:out  # hold changes
=== follow                 # optional explicit follow part
```

Sizes: `tiny` `small` `half` `three-quarter` `full` `long` `reaching` `extended` or a number.
Counts: `1` `2&` `3a` `&` `4-1` `S` `Q`.
