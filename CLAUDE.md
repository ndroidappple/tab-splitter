# Working on Apiece

Read `docs/design/brief.md` before changing anything people see. Run `npm test` and `npm run test:page` before committing.

## Words must match behavior

Every button, instruction, status and message says exactly what happens. The same goes for function names,
comments, error messages and docs.

Whenever a change touches wording, or touches what a control does, check it before finishing:

1. Read the handler, and the server code or API it calls. Don't judge the label by how it sounds.
2. Compare both ways: does the label cover everything the tap can do, and does the tap do everything the label says?
3. Check the other places that use the same words, and the states that change what's true: empty, closed, already
   paid, only one option, no share menu, a different device.
4. Report the mismatches you found, and add a test for any that involve money.

Mismatches this app has had:

- One path named out of several: "Take a photo" opened a menu of camera, library and files.
- Copying, opening another app or a share menu described as sending or paying.
- Marking something as paid described as if money moved.
- What a friend reported shown as confirmed.
- A guess stated as fact, such as why something is slow.
- "Everyone" or "everything" when some people or items are left out.
