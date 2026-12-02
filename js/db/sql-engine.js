/**
 * Pure JavaScript Relational SQL Query Engine
 * Executes SELECT (with multi-JOIN, WHERE, GROUP BY, aggregates, ORDER BY, LIMIT),
 * INSERT, UPDATE, DELETE, SHOW TABLES, and DESCRIBE against local OlistDB.
 */

window.OlistSQL = (function () {
  function tokenizeValuesList(str) {
    const tokens = [];
    let curr = '';
    let inQuote = false;
    let quoteChar = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (inQuote) {
        if (ch === quoteChar && str[i + 1] === quoteChar) {
          curr += quoteChar;
          i++;
        } else if (ch === quoteChar) {
          inQuote = false;
          curr += ch;
        } else {
          curr += ch;
        }
      } else if (ch === "'" || ch === '"') {
        inQuote = true;
        quoteChar = ch;
        curr += ch;
      } else if (ch === ',') {
        tokens.push(curr.trim());
        curr = '';
      } else {
        curr += ch;
      }
    }
    if (curr.trim()) tokens.push(curr.trim());
    return tokens;
  }

  function splitTopLevelCommas(str) {
    const parts = [];
    let curr = '';
    let depth = 0;
    let inQuote = false;
    let quoteChar = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (inQuote) {
        if (ch === quoteChar) inQuote = false;
        curr += ch;
      } else if (ch === "'" || ch === '"') {
        inQuote = true;
        quoteChar = ch;
        curr += ch;
      } else if (ch === '(') {
        depth++;
        curr += ch;
      } else if (ch === ')') {
        depth = Math.max(0, depth - 1);
        curr += ch;
      } else if (ch === ',' && depth === 0) {
        parts.push(curr.trim());
        curr = '';
      } else {
        curr += ch;
      }
    }
    if (curr.trim()) parts.push(curr.trim());
    return parts;
  }

  function parseLiteral(raw) {
    const s = raw.trim();
    if (/^NULL$/i.test(s)) return null;
    if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
      return s.slice(1, -1);
    }
    if (s !== '' && !Number.isNaN(Number(s))) return Number(s);
    return s;
  }

  function resolveField(row, expr) {
    const key = expr.trim();
    if (key in row) return row[key];
    // Try stripping table/alias prefix if unambiguous
    if (key.includes('.')) {
      const shortKey = key.split('.').pop();
      if (shortKey in row) return row[shortKey];
    }
    // Check suffix match
    const match = Object.keys(row).find((k) => k === key || k.endsWith('.' + key));
    return match !== undefined ? row[match] : undefined;
  }

  function splitLogical(whereClause, keyword) {
    const parts = [];
    let curr = '';
    let inQuote = false;
    let quoteChar = '';
    let depth = 0;
    const upper = whereClause.toUpperCase();
    const kwLen = keyword.length;

    for (let i = 0; i < whereClause.length; i++) {
      const ch = whereClause[i];
      if (inQuote) {
        if (ch === quoteChar) inQuote = false;
        curr += ch;
        continue;
      }
      if (ch === "'" || ch === '"') {
        inQuote = true;
        quoteChar = ch;
        curr += ch;
        continue;
      }
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);

      if (
        depth === 0 &&
        upper.slice(i, i + kwLen + 2) === ` ${keyword} ` &&
        i > 0
      ) {
        parts.push(curr.trim());
        curr = '';
        i += kwLen + 1;
        continue;
      }
      curr += ch;
    }
    if (curr.trim()) parts.push(curr.trim());
    return parts;
  }

  function evalCondition(row, cond) {
    const trimmed = cond.trim().replace(/^\((.*)\)$/, '$1').trim();

    const isNullMatch = trimmed.match(/^(.+?)\s+IS\s+(NOT\s+)?NULL$/i);
    if (isNullMatch) {
      const val = resolveField(row, isNullMatch[1]);
      const isEmpty = val === null || val === undefined || val === '';
      return isNullMatch[2] ? !isEmpty : isEmpty;
    }

    const inMatch = trimmed.match(/^(.+?)\s+(NOT\s+)?IN\s*\((.+)\)$/i);
    if (inMatch) {
      const val = resolveField(row, inMatch[1]);
      const list = tokenizeValuesList(inMatch[3]).map(parseLiteral);
      const found = list.some((item) => String(item) === String(val));
      return inMatch[2] ? !found : found;
    }

    const likeMatch = trimmed.match(/^(.+?)\s+(NOT\s+)?LIKE\s+(.+)$/i);
    if (likeMatch) {
      const val = String(resolveField(row, likeMatch[1]) ?? '');
      const pattern = String(parseLiteral(likeMatch[3]));
      const regexStr =
        '^' +
        pattern
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/%/g, '.*')
          .replace(/_/g, '.') +
        '$';
      const matches = new RegExp(regexStr, 'i').test(val);
      return likeMatch[2] ? !matches : matches;
    }

    const opMatch = trimmed.match(/^(.+?)\s*(=|!=|<>|>=|<=|>|<)\s*(.+)$/);
    if (!opMatch) {
      throw new Error(`Unsupported WHERE condition: "${cond}"`);
    }

    const leftVal = resolveField(row, opMatch[1]);
    const op = opMatch[2];
    const rightVal = parseLiteral(opMatch[3]);

    const leftNum = Number(leftVal);
    const rightNum = Number(rightVal);
    const numericCompare =
      leftVal !== '' &&
      leftVal !== null &&
      leftVal !== undefined &&
      rightVal !== '' &&
      rightVal !== null &&
      !Number.isNaN(leftNum) &&
      !Number.isNaN(rightNum);

    const a = numericCompare ? leftNum : String(leftVal ?? '').toLowerCase();
    const b = numericCompare ? rightNum : String(rightVal ?? '').toLowerCase();

    switch (op) {
      case '=':
        return a === b;
      case '!=':
      case '<>':
        return a !== b;
      case '>':
        return a > b;
      case '<':
        return a < b;
      case '>=':
        return a >= b;
      case '<=':
        return a <= b;
      default:
        return false;
    }
  }

  function buildWherePredicate(whereClause) {
    if (!whereClause) return () => true;
    const orBranches = splitLogical(whereClause, 'OR');
    return (row) =>
      orBranches.some((branch) => {
        const andConds = splitLogical(branch, 'AND');
        return andConds.every((c) => evalCondition(row, c));
      });
  }

  function namespaceRow(row, alias) {
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      out[`${alias}.${k}`] = v;
      if (!(k in out)) out[k] = v;
    }
    return out;
  }

  function mergeRows(left, right, rightAlias) {
    const merged = { ...left };
    if (right) {
      for (const [k, v] of Object.entries(right)) {
        merged[`${rightAlias}.${k}`] = v;
        if (!(k in merged)) merged[k] = v;
      }
    }
    return merged;
  }

  function parseSelectSpec(selectStr) {
    const rawItems = splitTopLevelCommas(selectStr);
    return rawItems.map((item) => {
      const asMatch = item.match(/^(.+?)\s+AS\s+([a-zA-Z0-9_]+|"[^"]+")$/i);
      const expr = (asMatch ? asMatch[1] : item).trim();
      const alias = asMatch ? asMatch[2].replace(/"/g, '') : null;

      // Check aggregate: COUNT(*), SUM(col), AVG(col), MIN(col), MAX(col)
      const aggMatch = expr.match(/^(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*(.+?)\s*\)$/i);
      if (aggMatch) {
        const fn = aggMatch[1].toUpperCase();
        const arg = aggMatch[2].trim();
        return {
          kind: 'agg',
          fn,
          arg,
          expr,
          outputName: alias || `${fn.toLowerCase()}_${arg === '*' ? 'all' : arg.replace(/\./g, '_')}`
        };
      }

      // Check simple arithmetic expression: e.g. oi.price + oi.freight_value
      const arithMatch = expr.match(/^([a-zA-Z0-9_.]+)\s*([+\-*/])\s*([a-zA-Z0-9_.]+)$/);
      if (arithMatch) {
        return {
          kind: 'arith',
          left: arithMatch[1],
          op: arithMatch[2],
          right: arithMatch[3],
          expr,
          outputName: alias || expr
        };
      }

      const defaultName = expr.includes('.') ? expr.split('.').pop() : expr;
      return {
        kind: expr === '*' ? 'wildcard' : 'col',
        expr,
        outputName: alias || defaultName
      };
    });
  }

  function evalScalarSpec(row, spec) {
    if (spec.kind === 'col') {
      return resolveField(row, spec.expr);
    }
    if (spec.kind === 'arith') {
      const l = Number(resolveField(row, spec.left) ?? 0);
      const r = Number(resolveField(row, spec.right) ?? 0);
      if (spec.op === '+') return Number((l + r).toFixed(2));
      if (spec.op === '-') return Number((l - r).toFixed(2));
      if (spec.op === '*') return Number((l * r).toFixed(2));
      if (spec.op === '/') return r === 0 ? null : Number((l / r).toFixed(2));
    }
    return null;
  }

  function evalAggregate(groupRows, spec) {
    if (spec.fn === 'COUNT') {
      if (spec.arg === '*') return groupRows.length;
      return groupRows.filter((r) => {
        const v = resolveField(r, spec.arg);
        return v !== null && v !== undefined && v !== '';
      }).length;
    }

    const nums = groupRows
      .map((r) => Number(resolveField(r, spec.arg)))
      .filter((n) => !Number.isNaN(n));

    if (nums.length === 0) return null;
    if (spec.fn === 'SUM') return Number(nums.reduce((a, b) => a + b, 0).toFixed(2));
    if (spec.fn === 'AVG') return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
    if (spec.fn === 'MIN') return Math.min(...nums);
    if (spec.fn === 'MAX') return Math.max(...nums);
    return null;
  }

  function stripSqlComments(sql) {
    return sql
      .split('\n')
      .map((line) => {
        let inQuote = false;
        let qChar = '';
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (inQuote) {
            if (ch === qChar) inQuote = false;
          } else if (ch === "'" || ch === '"') {
            inQuote = true;
            qChar = ch;
          } else if (ch === '-' && line[i + 1] === '-') {
            return line.slice(0, i);
          }
        }
        return line;
      })
      .join('\n');
  }

  function splitStatements(sql) {
    const cleaned = stripSqlComments(sql);
    const stmts = [];
    let curr = '';
    let inQuote = false;
    let qChar = '';
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inQuote) {
        if (ch === qChar && cleaned[i + 1] === qChar) {
          curr += ch + ch;
          i++;
        } else {
          if (ch === qChar) inQuote = false;
          curr += ch;
        }
      } else if (ch === "'" || ch === '"') {
        inQuote = true;
        qChar = ch;
        curr += ch;
      } else if (ch === ';') {
        if (curr.trim()) stmts.push(curr.trim());
        curr = '';
      } else {
        curr += ch;
      }
    }
    if (curr.trim()) stmts.push(curr.trim());
    return stmts;
  }

  function mapSqlType(rawType) {
    const t = rawType.toUpperCase();
    if (/INT|DECIMAL|NUMERIC|FLOAT|DOUBLE|REAL|NUMBER/.test(t)) return 'number';
    if (/DATE|TIME/.test(t)) return 'datetime';
    return 'string';
  }

  function parseCreateTable(sql) {
    const m = sql.match(
      /^CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]+)\)$/i
    );
    if (!m) return null;

    const ifNotExists = Boolean(m[1]);
    const tableName = m[2];
    const body = m[3];
    const defs = splitTopLevelCommas(body);

    const columns = [];
    const pk = [];
    const fks = [];

    for (const def of defs) {
      const pkConstraint = def.match(/^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)$/i);
      if (pkConstraint) {
        pkConstraint[1]
          .split(',')
          .map((c) => c.trim().replace(/[`"]/g, ''))
          .forEach((c) => {
            if (!pk.includes(c)) pk.push(c);
          });
        continue;
      }

      const fkConstraint = def.match(
        /^(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]+)\)/i
      );
      if (fkConstraint) {
        const col = fkConstraint[1].trim().replace(/[`"]/g, '');
        const refTable = fkConstraint[2].trim();
        const refColumn = fkConstraint[3].trim().replace(/[`"]/g, '');
        fks.push({ column: col, refTable, refColumn });
        continue;
      }

      const colMatch = def.match(/^([`"]?[a-zA-Z_][a-zA-Z0-9_]*[`"]?)\s+([a-zA-Z]+(?:\s*\([^)]+\))?)(.*)$/i);
      if (!colMatch) {
        throw new Error(`Invalid column definition in CREATE TABLE: "${def}"`);
      }
      const colName = colMatch[1].replace(/[`"]/g, '');
      const dataType = mapSqlType(colMatch[2]);
      const rest = colMatch[3] || '';
      const isPk = /\bPRIMARY\s+KEY\b/i.test(rest);
      if (isPk && !pk.includes(colName)) pk.push(colName);

      columns.push({ name: colName, type: dataType, pk: isPk });
    }

    if (columns.length === 0) {
      throw new Error('CREATE TABLE requires at least one column.');
    }
    if (pk.length === 0) {
      pk.push(columns[0].name);
      columns[0].pk = true;
    } else {
      columns.forEach((c) => {
        if (pk.includes(c.name)) c.pk = true;
      });
    }
    fks.forEach((fk) => {
      const targetCol = columns.find((c) => c.name === fk.column);
      if (targetCol) targetCol.fk = `${fk.refTable}.${fk.refColumn}`;
    });

    return { tableName, ifNotExists, schemaDef: { pk, fks, columns } };
  }

  async function execute(rawSql) {
    const start = performance.now();
    const statements = splitStatements(rawSql);
    if (statements.length === 0) throw new Error('Please enter a SQL query.');

    let lastRes = null;
    for (const stmt of statements) {
      lastRes = await executeSingle(stmt, start);
    }
    if (statements.length > 1 && lastRes) {
      lastRes.summary = `${statements.length} statements executed — ${lastRes.summary}`;
    }
    return lastRes;
  }

  async function executeSingle(sql, start) {
    // 0a. CREATE TABLE
    if (/^CREATE\s+TABLE\b/i.test(sql)) {
      const parsed = parseCreateTable(sql);
      if (!parsed) throw new Error('Invalid CREATE TABLE syntax.');
      const created = await window.OlistDB.createTable(
        parsed.tableName,
        parsed.schemaDef,
        parsed.ifNotExists
      );
      return buildResult(
        ['table_name', 'columns', 'primary_key', 'status'],
        [
          {
            table_name: parsed.tableName,
            columns: parsed.schemaDef.columns.length,
            primary_key: parsed.schemaDef.pk.join(', '),
            status: created ? 'CREATED' : 'ALREADY EXISTS (SKIPPED)'
          }
        ],
        start,
        created ? `CREATE TABLE (${parsed.tableName})` : `CREATE TABLE IF NOT EXISTS (${parsed.tableName})`
      );
    }

    // 0b. DROP TABLE
    const dropMatch = sql.match(/^DROP\s+TABLE\s+(IF\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)$/i);
    if (dropMatch) {
      const ifExists = Boolean(dropMatch[1]);
      const tableName = dropMatch[2];
      const dropped = await window.OlistDB.dropTable(tableName, ifExists);
      return buildResult(
        ['table_name', 'status'],
        [{ table_name: tableName, status: dropped ? 'DROPPED' : 'NOT FOUND (SKIPPED)' }],
        start,
        `DROP TABLE (${tableName})`
      );
    }

    // 1. SHOW TABLES
    if (/^SHOW\s+TABLES$/i.test(sql)) {
      const stats = window.OlistDB.getStats();
      const rows = window.OlistDB.getTableNames().map((t) => ({
        table_name: t,
        row_count: stats.counts[t],
        primary_key: window.OlistDB.getSchema(t).pk.join(', '),
        description: window.OlistDB.getSchema(t).description
      }));
      return buildResult(['table_name', 'row_count', 'primary_key', 'description'], rows, start, 'SHOW TABLES');
    }

    // 2. DESCRIBE <table>
    const descMatch = sql.match(/^(?:DESCRIBE|DESC)\s+([a-zA-Z0-9_]+)$/i);
    if (descMatch) {
      const tableName = descMatch[1];
      const schema = window.OlistDB.getSchema(tableName);
      if (!schema) throw new Error(`Unknown table "${tableName}"`);
      const rows = schema.columns.map((c) => ({
        column_name: c.name,
        data_type: c.type,
        key: c.pk ? 'PK' : c.fk ? 'FK' : '',
        references: c.fk || ''
      }));
      return buildResult(['column_name', 'data_type', 'key', 'references'], rows, start, 'DESCRIBE');
    }

    // 3. INSERT INTO
    const insertMatch = sql.match(
      /^INSERT\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\((.+)\)$/is
    );
    if (insertMatch) {
      const tableName = insertMatch[1];
      const cols = insertMatch[2].split(',').map((c) => c.trim());
      const vals = tokenizeValuesList(insertMatch[3]).map(parseLiteral);
      if (cols.length !== vals.length) {
        throw new Error(`Column count (${cols.length}) does not match value count (${vals.length}).`);
      }
      const rowObj = {};
      cols.forEach((c, idx) => {
        rowObj[c] = vals[idx];
      });
      const inserted = await window.OlistDB.insertRow(tableName, rowObj);
      return buildResult(Object.keys(inserted), [inserted], start, 'INSERT (1 row inserted)');
    }

    // 4. UPDATE
    const updateMatch = sql.match(
      /^UPDATE\s+([a-zA-Z0-9_]+)\s+SET\s+(.+?)(?:\s+WHERE\s+(.+))?$/is
    );
    if (updateMatch) {
      const tableName = updateMatch[1];
      const setAssignments = splitTopLevelCommas(updateMatch[2]).map((pair) => {
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) throw new Error(`Invalid SET clause: "${pair}"`);
        return {
          col: pair.slice(0, eqIdx).trim(),
          val: parseLiteral(pair.slice(eqIdx + 1))
        };
      });
      const pred = buildWherePredicate(updateMatch[3]);
      const count = await window.OlistDB.updateRows(tableName, pred, (row) => {
        setAssignments.forEach((a) => {
          row[a.col] = a.val;
        });
        return row;
      });
      return buildResult(['status', 'rows_affected'], [{ status: 'OK', rows_affected: count }], start, `UPDATE (${count} rows updated)`);
    }

    // 5. DELETE FROM
    const deleteMatch = sql.match(/^DELETE\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+(.+))?$/is);
    if (deleteMatch) {
      const tableName = deleteMatch[1];
      const pred = buildWherePredicate(deleteMatch[2]);
      const count = await window.OlistDB.deleteRows(tableName, pred);
      return buildResult(['status', 'rows_deleted'], [{ status: 'OK', rows_deleted: count }], start, `DELETE (${count} rows deleted)`);
    }

    // 6. SELECT ... FROM ...
    const selectMatch = sql.match(
      /^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?([\s\S]*)$/i
    );
    if (!selectMatch) {
      throw new Error(
        'Syntax error. Supported statements: SELECT, INSERT INTO, UPDATE, DELETE FROM, SHOW TABLES, DESCRIBE.'
      );
    }

    const selectRaw = selectMatch[1].trim();
    const baseTable = selectMatch[2].trim();
    let baseAlias = selectMatch[3] ? selectMatch[3].trim() : baseTable;
    let tail = selectMatch[4] || '';

    // Avoid treating keywords as table alias
    if (/^(WHERE|JOIN|INNER|LEFT|GROUP|ORDER|LIMIT)$/i.test(baseAlias)) {
      tail = ` ${baseAlias}${tail}`;
      baseAlias = baseTable;
    }

    // Extract optional clauses cleanly
    const joins = [];
    const joinRegex = /^\s*(INNER|LEFT)?\s*JOIN\s+([a-zA-Z0-9_]+)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?\s+ON\s+([a-zA-Z0-9_.]+)\s*=\s*([a-zA-Z0-9_.]+)/i;
    while (true) {
      const jm = tail.match(joinRegex);
      if (!jm) break;
      joins.push({
        type: (jm[1] || 'INNER').toUpperCase(),
        table: jm[2],
        alias: jm[3] || jm[2],
        leftCol: jm[4],
        rightCol: jm[5]
      });
      tail = tail.slice(jm[0].length);
    }

    let whereClause = null;
    let groupByClause = null;
    let orderByClause = null;
    let limitCount = null;

    const limitMatch = tail.match(/\s+LIMIT\s+(\d+)\s*$/i);
    if (limitMatch) {
      limitCount = parseInt(limitMatch[1], 10);
      tail = tail.slice(0, limitMatch.index);
    }

    const orderMatch = tail.match(/\s+ORDER\s+BY\s+([\s\S]+)$/i);
    if (orderMatch) {
      orderByClause = orderMatch[1].trim();
      tail = tail.slice(0, orderMatch.index);
    }

    const groupMatch = tail.match(/\s+GROUP\s+BY\s+([\s\S]+)$/i);
    if (groupMatch) {
      groupByClause = groupMatch[1].trim();
      tail = tail.slice(0, groupMatch.index);
    }

    const whereMatch = tail.match(/^\s*WHERE\s+([\s\S]+)$/i);
    if (whereMatch) {
      whereClause = whereMatch[1].trim();
      tail = '';
    }

    if (tail.trim() !== '') {
      throw new Error(`Unexpected SQL clause near: "${tail.trim()}"`);
    }

    // Load base rows
    let workingRows = window.OlistDB.getTable(baseTable).map((r) => namespaceRow(r, baseAlias));

    // Execute JOINs using hash index for O(N + M) speed
    for (const j of joins) {
      const rightRows = window.OlistDB.getTable(j.table);
      const rightIndex = new Map();

      // Determine which side of ON belongs to the right table
      const rightColPrefixed = j.rightCol.startsWith(j.alias + '.') || j.rightCol.startsWith(j.table + '.');
      const rightKeyName = rightColPrefixed
        ? j.rightCol.split('.').pop()
        : j.leftCol.split('.').pop();
      const leftLookupCol = rightColPrefixed ? j.leftCol : j.rightCol;

      for (const rr of rightRows) {
        const k = String(rr[rightKeyName] ?? '');
        if (!rightIndex.has(k)) rightIndex.set(k, []);
        rightIndex.get(k).push(rr);
      }

      const nextRows = [];
      for (const lr of workingRows) {
        const k = String(resolveField(lr, leftLookupCol) ?? '');
        const matches = rightIndex.get(k);
        if (matches && matches.length > 0) {
          for (const rr of matches) {
            nextRows.push(mergeRows(lr, rr, j.alias));
          }
        } else if (j.type === 'LEFT') {
          nextRows.push(mergeRows(lr, null, j.alias));
        }
      }
      workingRows = nextRows;
    }

    // Apply WHERE filter
    if (whereClause) {
      const pred = buildWherePredicate(whereClause);
      workingRows = workingRows.filter(pred);
    }

    const specs = parseSelectSpec(selectRaw);
    const hasAggregates = specs.some((s) => s.kind === 'agg');

    let outputRows = [];
    let outputColumns = [];

    if (groupByClause || hasAggregates) {
      const groupCols = groupByClause
        ? groupByClause.split(',').map((c) => c.trim())
        : [];
      const groups = new Map();

      if (groupCols.length === 0) {
        groups.set('__ALL__', workingRows);
      } else {
        for (const r of workingRows) {
          const gKey = groupCols.map((c) => String(resolveField(r, c) ?? 'NULL')).join('||');
          if (!groups.has(gKey)) groups.set(gKey, []);
          groups.get(gKey).push(r);
        }
      }

      for (const gRows of groups.values()) {
        const sample = gRows[0] || {};
        const outObj = {};
        for (const spec of specs) {
          if (spec.kind === 'agg') {
            outObj[spec.outputName] = evalAggregate(gRows, spec);
          } else if (spec.kind === 'wildcard') {
            Object.keys(sample)
              .filter((k) => !k.includes('.'))
              .forEach((k) => {
                outObj[k] = sample[k];
              });
          } else {
            outObj[spec.outputName] = evalScalarSpec(sample, spec);
          }
        }
        outputRows.push(outObj);
      }

      outputColumns = specs.flatMap((s) =>
        s.kind === 'wildcard' && outputRows[0] ? Object.keys(outputRows[0]) : [s.outputName]
      );
    } else {
      if (specs.length === 1 && specs[0].kind === 'wildcard') {
        outputRows = workingRows.map((r) => {
          const clean = {};
          for (const [k, v] of Object.entries(r)) {
            if (!k.includes('.')) clean[k] = v;
          }
          return clean;
        });
        outputColumns = outputRows[0]
          ? Object.keys(outputRows[0])
          : window.OlistDB.getSchema(baseTable).columns.map((c) => c.name);
      } else {
        outputRows = workingRows.map((r) => {
          const obj = {};
          for (const spec of specs) {
            if (spec.kind === 'wildcard') {
              for (const [k, v] of Object.entries(r)) {
                if (!k.includes('.')) obj[k] = v;
              }
            } else {
              obj[spec.outputName] = evalScalarSpec(r, spec);
            }
          }
          return obj;
        });
        outputColumns = outputRows[0]
          ? Object.keys(outputRows[0])
          : specs.map((s) => s.outputName);
      }
    }

    // Apply ORDER BY
    if (orderByClause) {
      const orderSpecs = orderByClause.split(',').map((part) => {
        const m = part.trim().match(/^(.+?)(?:\s+(ASC|DESC))?$/i);
        return {
          col: m[1].trim(),
          dir: (m[2] || 'ASC').toUpperCase() === 'DESC' ? -1 : 1
        };
      });

      outputRows.sort((a, b) => {
        for (const os of orderSpecs) {
          const va = resolveField(a, os.col);
          const vb = resolveField(b, os.col);
          if (va === vb) continue;
          if (va === null || va === undefined) return 1;
          if (vb === null || vb === undefined) return -1;
          const na = Number(va);
          const nb = Number(vb);
          if (!Number.isNaN(na) && !Number.isNaN(nb)) {
            return (na - nb) * os.dir;
          }
          return String(va).localeCompare(String(vb)) * os.dir;
        }
        return 0;
      });
    }

    const totalMatched = outputRows.length;
    if (limitCount !== null) {
      outputRows = outputRows.slice(0, limitCount);
    }

    return buildResult(
      outputColumns,
      outputRows,
      start,
      `SELECT (${outputRows.length} of ${totalMatched} rows)`
    );
  }

  function buildResult(columns, rows, startTime, summary) {
    return {
      columns,
      rows,
      executionMs: Number((performance.now() - startTime).toFixed(2)),
      summary
    };
  }

  return { execute };
})();
