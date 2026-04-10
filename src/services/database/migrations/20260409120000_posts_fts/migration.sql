CREATE VIRTUAL TABLE posts_fts USING fts5(
  title,
  content,
  content=posts,
  content_rowid=rowid
);
--> statement-breakpoint
INSERT INTO posts_fts(rowid, title, content)
  SELECT rowid, title, content FROM posts;
--> statement-breakpoint
CREATE TRIGGER posts_fts_ai AFTER INSERT ON posts BEGIN
  INSERT INTO posts_fts(rowid, title, content)
    VALUES (NEW.rowid, NEW.title, NEW.content);
END;
--> statement-breakpoint
CREATE TRIGGER posts_fts_ad AFTER DELETE ON posts BEGIN
  INSERT INTO posts_fts(posts_fts, rowid, title, content)
    VALUES ('delete', OLD.rowid, OLD.title, OLD.content);
END;
--> statement-breakpoint
CREATE TRIGGER posts_fts_au AFTER UPDATE ON posts BEGIN
  INSERT INTO posts_fts(posts_fts, rowid, title, content)
    VALUES ('delete', OLD.rowid, OLD.title, OLD.content);
  INSERT INTO posts_fts(rowid, title, content)
    VALUES (NEW.rowid, NEW.title, NEW.content);
END;
