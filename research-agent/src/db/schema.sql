CREATE TABLE research (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 1000),
  description TEXT,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('id', 'en')),
  paper_limit INTEGER NOT NULL DEFAULT 5 CHECK (paper_limit BETWEEN 1 AND 20),
  year_from INTEGER CHECK (year_from BETWEEN 1 AND 9999),
  year_to INTEGER CHECK (year_to BETWEEN 1 AND 9999),
  download_pdf INTEGER NOT NULL DEFAULT 0 CHECK (download_pdf IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT,
  deleted_by TEXT,
  CHECK (year_from <= year_to)
) STRICT;

CREATE UNIQUE INDEX research_active_title ON research (title) WHERE deleted_at IS NULL;

CREATE TABLE papers (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL CHECK (trim(source) <> ''),
  external_id TEXT NOT NULL CHECK (trim(external_id) <> ''),
  doi TEXT UNIQUE CHECK (
    doi IS NULL OR (
      doi = lower(doi) AND doi GLOB '10.[0-9]*/*?'
      AND doi NOT GLOB ('*[' || char(9, 10, 11, 12, 13, 32) || ']*')
    )
  ),
  title TEXT NOT NULL CHECK (trim(title) <> ''),
  publication_year INTEGER CHECK (publication_year BETWEEN 1 AND 9999),
  venue TEXT,
  publisher TEXT,
  url TEXT NOT NULL,
  pdf_url TEXT,
  pdf_path TEXT,
  citation_count INTEGER CHECK (citation_count >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT,
  deleted_by TEXT,
  UNIQUE (source, external_id)
) STRICT;

CREATE TABLE paper_authors (
  id INTEGER PRIMARY KEY,
  paper_id INTEGER NOT NULL REFERENCES papers (id),
  author_name TEXT NOT NULL CHECK (trim(author_name) <> ''),
  external_id TEXT,
  affiliation TEXT,
  author_order INTEGER NOT NULL CHECK (author_order > 0),
  UNIQUE (paper_id, author_order)
) STRICT;

CREATE TABLE IF NOT EXISTS abstractions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  original_text TEXT,
  background TEXT,
  objective TEXT,
  methodology TEXT,
  results TEXT,
  conclusion TEXT,
  keywords TEXT,
  deleted_at TEXT,
  deleted_by TEXT,
  paper_id INTEGER REFERENCES papers (id),
  created_at TEXT
);

CREATE UNIQUE INDEX abstractions_paper_id ON abstractions (paper_id, id);

CREATE TABLE research_runs (
  id INTEGER PRIMARY KEY,
  research_id INTEGER NOT NULL REFERENCES research (id),
  research_title TEXT NOT NULL CHECK (length(trim(research_title)) BETWEEN 1 AND 1000),
  run_type TEXT NOT NULL CHECK (run_type IN ('discovery', 'reanalyze', 'gap_analysis')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'running', 'completed', 'partial', 'failed', 'cancelled')
  ),
  paper_limit INTEGER NOT NULL CHECK (paper_limit BETWEEN 1 AND 20),
  year_from INTEGER CHECK (year_from BETWEEN 1 AND 9999),
  year_to INTEGER CHECK (year_to BETWEEN 1 AND 9999),
  language TEXT NOT NULL CHECK (language IN ('id', 'en')),
  download_pdf INTEGER NOT NULL CHECK (download_pdf IN (0, 1)),
  focus_weight INTEGER NOT NULL CHECK (focus_weight BETWEEN 1 AND 100),
  object_weight INTEGER NOT NULL CHECK (object_weight BETWEEN 1 AND 100),
  method_weight INTEGER NOT NULL CHECK (method_weight BETWEEN 1 AND 100),
  context_weight INTEGER NOT NULL CHECK (context_weight BETWEEN 1 AND 100),
  relevant_threshold REAL NOT NULL CHECK (relevant_threshold BETWEEN 0 AND 1),
  partial_threshold REAL NOT NULL CHECK (partial_threshold BETWEEN 0 AND 1),
  minimum_coverage REAL NOT NULL CHECK (minimum_coverage BETWEEN 0 AND 1),
  scoring_version TEXT NOT NULL CHECK (trim(scoring_version) <> ''),
  report_path TEXT,
  trace_id TEXT,
  model_id TEXT NOT NULL,
  error_code TEXT,
  error_message TEXT,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  CHECK (year_from <= year_to),
  CHECK (focus_weight + object_weight + method_weight + context_weight = 100),
  CHECK (partial_threshold < relevant_threshold)
) STRICT;

CREATE INDEX research_runs_research_id ON research_runs (research_id);

CREATE TABLE research_queries (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES research_runs (id),
  provider TEXT NOT NULL,
  query TEXT NOT NULL,
  result_count INTEGER NOT NULL DEFAULT 0 CHECK (result_count >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE INDEX research_queries_run_id ON research_queries (run_id);

CREATE TABLE paper_analyses (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES research_runs (id),
  paper_id INTEGER NOT NULL REFERENCES papers (id),
  abstraction_id INTEGER NOT NULL,
  relevance_score REAL CHECK (relevance_score BETWEEN 0 AND 1),
  evidence_coverage REAL NOT NULL CHECK (evidence_coverage BETWEEN 0 AND 1),
  relevance TEXT NOT NULL CHECK (
    relevance IN ('relevant', 'partially_relevant', 'not_relevant', 'insufficient_information')
  ),
  reason TEXT NOT NULL,
  recommendation TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (run_id, paper_id),
  FOREIGN KEY (paper_id, abstraction_id) REFERENCES abstractions (paper_id, id),
  CHECK ((relevance_score IS NULL) = (relevance = 'insufficient_information'))
) STRICT;

CREATE INDEX paper_analyses_abstraction ON paper_analyses (paper_id, abstraction_id);

CREATE TABLE aspect_analyses (
  id INTEGER PRIMARY KEY,
  analysis_id INTEGER NOT NULL REFERENCES paper_analyses (id),
  aspect TEXT NOT NULL CHECK (aspect IN ('focus', 'object', 'method', 'context')),
  score REAL CHECK (score IN (0, 0.25, 0.5, 0.75, 1)),
  status TEXT NOT NULL CHECK (status IN ('match', 'mismatch', 'not_stated', 'not_applicable')),
  title_requirement TEXT,
  abstract_coverage TEXT,
  UNIQUE (analysis_id, aspect),
  CHECK (
    (status = 'match' AND score IS NOT NULL AND score > 0)
    OR (status = 'mismatch' AND score IS NOT NULL AND score = 0)
    OR (status IN ('not_stated', 'not_applicable') AND score IS NULL)
  ),
  CHECK ((title_requirement IS NULL) = (status = 'not_applicable')),
  CHECK ((abstract_coverage IS NULL) = (score IS NULL))
) STRICT;

CREATE TABLE aspect_evidences (
  id INTEGER PRIMARY KEY,
  aspect_analysis_id INTEGER NOT NULL REFERENCES aspect_analyses (id),
  sentence_id INTEGER NOT NULL CHECK (sentence_id > 0),
  quote TEXT NOT NULL CHECK (trim(quote) <> ''),
  UNIQUE (aspect_analysis_id, sentence_id)
) STRICT;

CREATE TABLE research_gaps (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES research_runs (id),
  aspect TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  recommendation TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE INDEX research_gaps_run_id ON research_gaps (run_id);
