-- A project's note is where its plan gets written down -- quotes, contacts,
-- what's left to buy -- and 200 characters on one line could not hold that.
-- Same ceiling as an expense's description (0015). Only raises the cap, so
-- every existing note already satisfies it; project expense notes stay short
-- captions at 200.
alter table projects drop constraint if exists projects_note_check;
alter table projects add constraint projects_note_check check (char_length(note) <= 1000);
