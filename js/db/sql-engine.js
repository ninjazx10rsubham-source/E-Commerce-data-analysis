/**
 * Pure JavaScript Relational SQL Engine (MySQL 8.0 Compatible Subset)
 * Executes 01_schema.sql, 02_seed_data.sql, 03_analysis_queries.sql, and live queries:
 * - CREATE DATABASE, USE, SET FOREIGN_KEY_CHECKS
 * - CREATE TABLE (PK, FK, INDEX, CHECK, ENGINE), DROP TABLE
 * - CREATE VIEW, DROP VIEW
 * - Multi-row INSERT INTO, UPDATE, DELETE FROM
 * - WITH CTEs, SELECT, INNER/LEFT JOIN, WHERE, GROUP BY, Aggregates, ORDER BY, LIMIT
 * - Functions: COUNT(DISTINCT), SUM, AVG, MIN, MAX, ROUND, COALESCE, NULLIF, DATE_FORMAT, DATEDIFF, CASE WHEN
 */

window.OlistSQL = (function () {
  function stripSqlComments(sql) {
    return sql
      .split('\n')
      .map((line) => {
        let inQuote = false;
        let qChar = '';
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (inQuote) {
            if (ch === '\\') {
              i++;
            } else if (ch === qChar) {
              inQuote = false;
            }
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
        if (ch === '\\' && i + 1 < cleaned.length) {
          curr += ch + cleaned[i + 1];
          i++;
        } else if (ch === qChar && cleaned[i + 1] === qChar) {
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

  function splitTopLevelCommas(str) {
    const parts = [];
    let curr = '';
    let depth = 0;
    let inQuote = false;
    let quoteChar = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (inQuote) {
        if (ch === '\\' && i + 1 < str.length) {
          curr += ch + str[i + 1];
          i++;
        } else if (ch === quoteChar && str[i + 1] === quoteChar) {
          curr += quoteChar + quoteChar;
          i++;
        } else {
          if (ch === quoteChar) inQuote = false;
          curr += ch;
        }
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

  function tokenizeValuesList(str) {
    return splitTopLevelCommas(str);
  }

  function splitValueTuples(valuesBlock) {
    const tuples = [];
    let curr = '';
    let depth = 0;
    let inQuote = false;
    let qChar = '';
    for (let i = 0; i < valuesBlock.length; i++) {
      const ch = valuesBlock[i];
      if (inQuote) {
        if (ch === '\\' && i + 1 < valuesBlock.length) {
          curr += ch + valuesBlock[i + 1];
          i++;
        } else if (ch === qChar && valuesBlock[i + 1] === qChar) {
          curr += qChar + qChar;
          i++;
        } else {
          if (ch === qChar) inQuote = false;
          curr += ch;
        }
      } else if (ch === "'" || ch === '"') {
        inQuote = true;
        qChar = ch;
        curr += ch;
      } else if (ch === '(') {
        if (depth === 0) curr = '';
        else curr += ch;
        depth++;
      } else if (ch === ')') {
        depth--;
        if (depth === 0) {
          tuples.push(curr);
          curr = '';
        } else {
          curr += ch;
        }
      } else if (depth > 0) {
        curr += ch;
      }
    }
    return tuples;
  }

  function parseLiteral(raw) {
    const s = raw.trim();
    if (/^NULL$/i.test(s)) return null;
    if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
      const inner = s.slice(1, -1);
      return inner
        .replace(/''/g, "'")
        .replace(/\\'/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
    }
    if (s !== '' && !Number.isNaN(Number(s))) return Number(s);
    return s;
  }

  function resolveField(row, expr) {
    const key = expr.trim();
    if (key in row) return row[key];
    if (key.includes('.')) {
      const shortKey = key.split('.').pop();
      if (shortKey in row) return row[shortKey];
    }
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

      if (depth === 0 && upper.slice(i, i + kwLen + 2) === ` ${keyword} ` && i > 0) {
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

  function parseDateMs(val) {
    if (!val) return null;
    const ms = Date.parse(String(val).trim().replace(' ', 'T'));
    return Number.isNaN(ms) ? null : ms;
  }

  function evalScalarExpr(row, rawExpr, ctes = {}) {
    const expr = rawExpr.trim();
    if (!expr) return null;

    // Scalar subquery referencing CTE: (SELECT col FROM cte_name)
    const subMatch = expr.match(/^\(\s*SELECT\s+([a-zA-Z0-9_.]+)\s+FROM\s+([a-zA-Z0-9_]+)\s*\)$/i);
    if (subMatch && ctes[subMatch[2]]) {
      const firstRow = ctes[subMatch[2]][0];
      return firstRow ? resolveField(firstRow, subMatch[1]) : null;
    }

    // Literal number or string
    if (/^(['"]).*\1$/.test(expr) || /^-?\d+(\.\d+)?$/.test(expr) || /^NULL$/i.test(expr)) {
      return parseLiteral(expr);
    }

    // CASE WHEN ... THEN ... ELSE ... END
    if (/^CASE\b/i.test(expr) && /\bEND$/i.test(expr)) {
      const inner = expr.replace(/^CASE\s+/i, '').replace(/\s+END$/i, '').trim();
      const elseIdx = inner.search(/\s+ELSE\s+/i);
      const whenPart = elseIdx >= 0 ? inner.slice(0, elseIdx) : inner;
      const elseExpr = elseIdx >= 0 ? inner.slice(elseIdx).replace(/^\s+ELSE\s+/i, '').trim() : 'NULL';

      const clauses = whenPart.split(/\s+WHEN\s+/i).filter(Boolean);
      for (const cl of clauses) {
        const m = cl.match(/^(?:WHEN\s+)?([\s\S]+?)\s+THEN\s+([\s\S]+)$/i);
        if (m && evalCondition(row, m[1].trim(), ctes)) {
          return evalScalarExpr(row, m[2].trim(), ctes);
        }
      }
      return evalScalarExpr(row, elseExpr, ctes);
    }

    // DATE_FORMAT(col, '%Y-%m')
    const dfMatch = expr.match(/^DATE_FORMAT\s*\(\s*(.+?)\s*,\s*['"](.+?)['"]\s*\)$/i);
    if (dfMatch) {
      const v = String(evalScalarExpr(row, dfMatch[1], ctes) ?? '');
      const fmt = dfMatch[2];
      if (!v) return '';
      if (fmt === '%Y-%m') return v.slice(0, 7);
      if (fmt === '%Y-%m-%d') return v.slice(0, 10);
      if (fmt === '%Y') return v.slice(0, 4);
      return v.slice(0, 10);
    }

    // DATEDIFF(d1, d2)
    const ddMatch = expr.match(/^DATEDIFF\s*\(([\s\S]+)\)$/i);
    if (ddMatch) {
      const args = splitTopLevelCommas(ddMatch[1]);
      if (args.length === 2) {
        const d1 = parseDateMs(evalScalarExpr(row, args[0], ctes));
        const d2 = parseDateMs(evalScalarExpr(row, args[1], ctes));
        if (d1 === null || d2 === null) return null;
        return Math.round((d1 - d2) / 86400000);
      }
    }

    // COALESCE(a, b)
    const coalMatch = expr.match(/^COALESCE\s*\(([\s\S]+)\)$/i);
    if (coalMatch) {
      const args = splitTopLevelCommas(coalMatch[1]);
      for (const a of args) {
        const val = evalScalarExpr(row, a, ctes);
        if (val !== null && val !== undefined && val !== '') return val;
      }
      return null;
    }

    // NULLIF(a, b)
    const nullifMatch = expr.match(/^NULLIF\s*\(([\s\S]+)\)$/i);
    if (nullifMatch) {
      const args = splitTopLevelCommas(nullifMatch[1]);
      if (args.length === 2) {
        const a = evalScalarExpr(row, args[0], ctes);
        const b = evalScalarExpr(row, args[1], ctes);
        return a === b ? null : a;
      }
    }

    // ROUND(expr, N)
    const roundMatch = expr.match(/^ROUND\s*\(([\s\S]+)\)$/i);
    if (roundMatch) {
      const args = splitTopLevelCommas(roundMatch[1]);
      const val = Number(evalScalarExpr(row, args[0], ctes));
      const digits = args[1] !== undefined ? Number(args[1]) : 0;
      if (Number.isNaN(val)) return null;
      return Number(val.toFixed(digits));
    }

    // Simple binary arithmetic outside parentheses
    let depth = 0;
    let inQ = false;
    let qCh = '';
    for (let i = expr.length - 1; i >= 0; i--) {
      const ch = expr[i];
      if (inQ) {
        if (ch === qCh) inQ = false;
        continue;
      }
      if (ch === "'" || ch === '"') {
        inQ = true;
        qCh = ch;
        continue;
      }
      if (ch === ')') depth++;
      else if (ch === '(') depth--;
      else if (depth === 0 && (ch === '+' || ch === '-' || ch === '*' || ch === '/') && i > 0) {
        const leftStr = expr.slice(0, i).trim();
        const rightStr = expr.slice(i + 1).trim();
        if (leftStr && rightStr) {
          const l = Number(evalScalarExpr(row, leftStr, ctes) ?? 0);
          const r = Number(evalScalarExpr(row, rightStr, ctes) ?? 0);
          if (ch === '+') return Number((l + r).toFixed(4));
          if (ch === '-') return Number((l - r).toFixed(4));
          if (ch === '*') return Number((l * r).toFixed(4));
          if (ch === '/') return r === 0 ? null : Number((l / r).toFixed(4));
        }
      }
    }

    if (expr.startsWith('(') && expr.endsWith(')')) {
      return evalScalarExpr(row, expr.slice(1, -1), ctes);
    }

    return resolveField(row, expr);
  }

  function evalCondition(row, cond, ctes = {}) {
    const trimmed = cond.trim().replace(/^\((.*)\)$/, '$1').trim();

    const betweenMatch = trimmed.match(/^(.+?)\s+BETWEEN\s+(.+?)\s+AND\s+(.+)$/i);
    if (betweenMatch) {
      const val = Number(evalScalarExpr(row, betweenMatch[1], ctes));
      const low = Number(parseLiteral(betweenMatch[2]));
      const high = Number(parseLiteral(betweenMatch[3]));
      return !Number.isNaN(val) && val >= low && val <= high;
    }

    const isNullMatch = trimmed.match(/^(.+?)\s+IS\s+(NOT\s+)?NULL$/i);
    if (isNullMatch) {
      const val = evalScalarExpr(row, isNullMatch[1], ctes);
      const isEmpty = val === null || val === undefined || val === '';
      return isNullMatch[2] ? !isEmpty : isEmpty;
    }

    const inMatch = trimmed.match(/^(.+?)\s+(NOT\s+)?IN\s*\((.+)\)$/i);
    if (inMatch) {
      const val = evalScalarExpr(row, inMatch[1], ctes);
      const list = tokenizeValuesList(inMatch[3]).map(parseLiteral);
      const found = list.some((item) => String(item) === String(val));
      return inMatch[2] ? !found : found;
    }

    const likeMatch = trimmed.match(/^(.+?)\s+(NOT\s+)?LIKE\s+(.+)$/i);
    if (likeMatch) {
      const val = String(evalScalarExpr(row, likeMatch[1], ctes) ?? '');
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

    const leftVal = evalScalarExpr(row, opMatch[1], ctes);
    const op = opMatch[2];
    const rightVal = evalScalarExpr(row, opMatch[3], ctes);

    const leftNum = Number(leftVal);
    const rightNum = Number(rightVal);
    const numericCompare =
      leftVal !== '' &&
      leftVal !== null &&
      leftVal !== undefined &&
      rightVal !== '' &&
      rightVal !== null &&
      rightVal !== undefined &&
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

  function buildWherePredicate(whereClause, ctes = {}) {
    if (!whereClause) return () => true;
    const orBranches = splitLogical(whereClause, 'OR');
    return (row) =>
      orBranches.some((branch) => {
        const andConds = splitLogical(branch, 'AND');
        return andConds.every((c) => evalCondition(row, c, ctes));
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

  function containsAggregate(expr) {
    return /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(expr);
  }

  function parseSelectSpec(selectStr) {
    const rawItems = splitTopLevelCommas(selectStr);
    return rawItems.map((item) => {
      const asMatch = item.match(/^([\s\S]+?)\s+AS\s+([a-zA-Z0-9_]+|"[^"]+")$/i);
      const expr = (asMatch ? asMatch[1] : item).trim();
      const alias = asMatch ? asMatch[2].replace(/"/g, '') : null;

      if (expr === '*') {
        return { kind: 'wildcard', expr, outputName: '*' };
      }

      return {
        kind: containsAggregate(expr) ? 'agg_expr' : 'scalar',
        expr,
        outputName: alias || (expr.includes('.') && !expr.includes('(') ? expr.split('.').pop() : expr)
      };
    });
  }

  function evalAggregateToken(groupRows, fn, argRaw, ctes) {
    const arg = argRaw.trim();
    if (fn === 'COUNT') {
      const distMatch = arg.match(/^DISTINCT\s+([\s\S]+)$/i);
      if (distMatch) {
        const seen = new Set();
        groupRows.forEach((r) => {
          const v = evalScalarExpr(r, distMatch[1], ctes);
          if (v !== null && v !== undefined && v !== '') seen.add(String(v));
        });
        return seen.size;
      }
      if (arg === '*') return groupRows.length;
      return groupRows.filter((r) => {
        const v = evalScalarExpr(r, arg, ctes);
        return v !== null && v !== undefined && v !== '';
      }).length;
    }

    const vals = groupRows
      .map((r) => evalScalarExpr(r, arg, ctes))
      .filter((v) => v !== null && v !== undefined && v !== '');

    if (vals.length === 0) return null;

    if (fn === 'MIN' || fn === 'MAX') {
      const allNumeric = vals.every((v) => !Number.isNaN(Number(v)));
      if (allNumeric) {
        const nums = vals.map(Number);
        return fn === 'MIN' ? Math.min(...nums) : Math.max(...nums);
      }
      const sorted = vals.map(String).sort();
      return fn === 'MIN' ? sorted[0] : sorted[sorted.length - 1];
    }

    const nums = vals.map(Number).filter((n) => !Number.isNaN(n));
    if (nums.length === 0) return null;
    if (fn === 'SUM') return Number(nums.reduce((a, b) => a + b, 0).toFixed(4));
    if (fn === 'AVG') return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4));
    return null;
  }

  function evalAggregateExpression(groupRows, rawExpr, ctes = {}) {
    let resolved = rawExpr.trim();
    const aggPattern = /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(([^()]*)\)/i;
    let safety = 0;
    while (aggPattern.test(resolved) && safety++ < 15) {
      resolved = resolved.replace(aggPattern, (_, fn, arg) => {
        const val = evalAggregateToken(groupRows, fn.toUpperCase(), arg, ctes);
        if (val === null || val === undefined) return 'NULL';
        if (typeof val === 'string') return "'" + val.replace(/'/g, "''") + "'";
        return String(val);
      });
    }
    const sample = groupRows[0] || {};
    return evalScalarExpr(sample, resolved, ctes);
  }

  function mapSqlType(rawType) {
    const t = rawType.toUpperCase();
    if (/INT|DECIMAL|NUMERIC|FLOAT|DOUBLE|REAL|NUMBER|TINYINT/.test(t)) return 'number';
    if (/DATE|TIME/.test(t)) return 'datetime';
    return 'string';
  }

  function parseCreateTable(sql) {
    const m = sql.match(
      /^CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]+?)\)(?:\s+ENGINE\s*=.*)?$/i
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
      // Ignore INDEX / KEY / UNIQUE INDEX / CHECK constraints cleanly
      if (/^(?:UNIQUE\s+)?(?:INDEX|KEY)\b/i.test(def)) continue;
      if (/^(?:CONSTRAINT\s+\S+\s+)?CHECK\s*\(/i.test(def)) continue;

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

      const colMatch = def.match(
        /^([`"]?[a-zA-Z_][a-zA-Z0-9_]*[`"]?)\s+([a-zA-Z]+(?:\s*\([^)]+\))?)(.*)$/i
      );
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

  async function resolveTableOrViewRows(name, ctes = {}) {
    if (ctes[name]) return ctes[name];
    const viewSql = window.OlistDB.getView(name);
    if (viewSql) {
      const res = await executeSelect(viewSql, performance.now(), ctes);
      return res.rows;
    }
    return window.OlistDB.getTable(name);
  }

  async function execute(rawSql, options = {}) {
    const start = performance.now();
    const statements = splitStatements(rawSql);
    if (statements.length === 0) throw new Error('Please enter a SQL query.');

    const runAll = async () => {
      let lastRes = null;
      for (const stmt of statements) {
        lastRes = await executeSingle(stmt, start);
      }
      if (statements.length > 1 && lastRes) {
        lastRes.summary = `${statements.length} statements executed — ${lastRes.summary}`;
      }
      return lastRes;
    };

    const result =
      statements.length > 5 && window.OlistDB.runBatch
        ? await window.OlistDB.runBatch(runAll)
        : await runAll();

    if (!options.skipLog && window.OlistDB.recordSQL) {
      window.OlistDB.recordSQL(rawSql, result.summary);
    }
    return result;
  }

  async function executeSingle(sql, start) {
    // CREATE DATABASE / USE / SET
    const createDbMatch = sql.match(/^CREATE\s+DATABASE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_]+)/i);
    if (createDbMatch) {
      return buildResult(['database', 'status'], [{ database: createDbMatch[1], status: 'READY' }], start, `CREATE DATABASE (${createDbMatch[1]})`);
    }

    const useMatch = sql.match(/^USE\s+([a-zA-Z0-9_]+)$/i);
    if (useMatch) {
      window.OlistDB.setActiveDatabase(useMatch[1]);
      return buildResult(['database', 'status'], [{ database: useMatch[1], status: 'ACTIVE' }], start, `USE ${useMatch[1]}`);
    }

    const setFkMatch = sql.match(/^SET\s+FOREIGN_KEY_CHECKS\s*=\s*(0|1|ON|OFF)$/i);
    if (setFkMatch) {
      const on = setFkMatch[1] === '1' || /^ON$/i.test(setFkMatch[1]);
      window.OlistDB.setForeignKeyChecks(on);
      return buildResult(['setting', 'value'], [{ setting: 'FOREIGN_KEY_CHECKS', value: on ? 1 : 0 }], start, 'SET FOREIGN_KEY_CHECKS');
    }

    // DROP VIEW
    const dropViewMatch = sql.match(/^DROP\s+VIEW\s+(IF\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)$/i);
    if (dropViewMatch) {
      await window.OlistDB.dropView(dropViewMatch[2]);
      return buildResult(['view', 'status'], [{ view: dropViewMatch[2], status: 'DROPPED' }], start, `DROP VIEW (${dropViewMatch[2]})`);
    }

    // CREATE VIEW
    const createViewMatch = sql.match(/^CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\s+([\s\S]+)$/i);
    if (createViewMatch) {
      await window.OlistDB.createView(createViewMatch[1], createViewMatch[2].trim());
      return buildResult(['view', 'status'], [{ view: createViewMatch[1], status: 'CREATED' }], start, `CREATE VIEW (${createViewMatch[1]})`);
    }

    // CREATE TABLE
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

    // DROP TABLE
    const dropMatch = sql.match(/^DROP\s+TABLE\s+(IF\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)$/i);
    if (dropMatch) {
      const ifExists = Boolean(dropMatch[1]);
      const tableName = dropMatch[2];
      const dropped = await window.OlistDB.dropTable(tableName, ifExists, !window.OlistDB.getForeignKeyChecks());
      return buildResult(
        ['table_name', 'status'],
        [{ table_name: tableName, status: dropped ? 'DROPPED' : 'NOT FOUND (SKIPPED)' }],
        start,
        `DROP TABLE (${tableName})`
      );
    }

    // SHOW TABLES
    if (/^SHOW\s+TABLES$/i.test(sql)) {
      const stats = window.OlistDB.getStats();
      const rows = window.OlistDB.getTableNames().map((t) => ({
        table_name: t,
        type: 'BASE TABLE',
        row_count: stats.counts[t],
        primary_key: window.OlistDB.getSchema(t).pk.join(', ')
      }));
      Object.keys(window.OlistDB.getViews()).forEach((v) => {
        rows.push({ table_name: v, type: 'VIEW', row_count: 'Virtual', primary_key: '—' });
      });
      return buildResult(['table_name', 'type', 'row_count', 'primary_key'], rows, start, 'SHOW TABLES');
    }

    // DESCRIBE <table>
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

    // INSERT INTO (supports single or multi-row VALUES (...), (...))
    const insertMatch = sql.match(
      /^INSERT\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*([\s\S]+)$/i
    );
    if (insertMatch) {
      const tableName = insertMatch[1];
      const cols = insertMatch[2].split(',').map((c) => c.trim());
      const tuples = splitValueTuples(insertMatch[3]);
      if (tuples.length === 0) throw new Error('No VALUES tuples found in INSERT INTO.');

      const rowsToInsert = tuples.map((tupleStr) => {
        const vals = tokenizeValuesList(tupleStr).map(parseLiteral);
        if (cols.length !== vals.length) {
          throw new Error(`Column count (${cols.length}) does not match value count (${vals.length}).`);
        }
        const obj = {};
        cols.forEach((c, idx) => {
          obj[c] = vals[idx];
        });
        return obj;
      });

      if (rowsToInsert.length === 1) {
        const inserted = await window.OlistDB.insertRow(tableName, rowsToInsert[0], { skipLog: true });
        return buildResult(Object.keys(inserted), [inserted], start, `INSERT (1 row into ${tableName})`);
      } else {
        const count = await window.OlistDB.insertRowsBatch(tableName, rowsToInsert, { skipLog: true });
        return buildResult(
          ['table_name', 'rows_inserted'],
          [{ table_name: tableName, rows_inserted: count }],
          start,
          `INSERT (${count} rows into ${tableName})`
        );
      }
    }

    // UPDATE
    const updateMatch = sql.match(/^UPDATE\s+([a-zA-Z0-9_]+)\s+SET\s+(.+?)(?:\s+WHERE\s+(.+))?$/is);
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
      const count = await window.OlistDB.updateRows(
        tableName,
        pred,
        (row) => {
          setAssignments.forEach((a) => {
            row[a.col] = a.val;
          });
          return row;
        },
        { skipLog: true }
      );
      return buildResult(['status', 'rows_affected'], [{ status: 'OK', rows_affected: count }], start, `UPDATE (${count} rows updated)`);
    }

    // DELETE FROM
    const deleteMatch = sql.match(/^DELETE\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+(.+))?$/is);
    if (deleteMatch) {
      const tableName = deleteMatch[1];
      const pred = buildWherePredicate(deleteMatch[2]);
      const count = await window.OlistDB.deleteRows(tableName, pred, { skipLog: true });
      return buildResult(['status', 'rows_deleted'], [{ status: 'OK', rows_deleted: count }], start, `DELETE (${count} rows deleted)`);
    }

    // WITH CTEs + SELECT
    if (/^WITH\b/i.test(sql)) {
      return await executeWithCTE(sql, start);
    }

    // SELECT
    if (/^SELECT\b/i.test(sql)) {
      return await executeSelect(sql, start, {});
    }

    throw new Error(
      'Syntax error. Supported: CREATE/DROP TABLE, CREATE/DROP VIEW, SELECT, WITH CTE, INSERT, UPDATE, DELETE, SHOW TABLES, DESCRIBE.'
    );
  }

  async function executeWithCTE(sql, start) {
    // Parse one or more CTEs: WITH a AS (...), b AS (...) SELECT ...
    let rest = sql.replace(/^WITH\s+/i, '').trim();
    const ctes = {};

    while (true) {
      const m = rest.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\s*\(/i);
      if (!m) break;
      const cteName = m[1];
      const openIdx = rest.indexOf('(');
      let depth = 0;
      let inQ = false;
      let qCh = '';
      let closeIdx = -1;
      for (let i = openIdx; i < rest.length; i++) {
        const ch = rest[i];
        if (inQ) {
          if (ch === qCh) inQ = false;
        } else if (ch === "'" || ch === '"') {
          inQ = true;
          qCh = ch;
        } else if (ch === '(') {
          depth++;
        } else if (ch === ')') {
          depth--;
          if (depth === 0) {
            closeIdx = i;
            break;
          }
        }
      }
      if (closeIdx === -1) throw new Error(`Unclosed CTE parenthesis for "${cteName}"`);
      const cteSql = rest.slice(openIdx + 1, closeIdx).trim();
      const cteRes = await executeSelect(cteSql, start, ctes);
      ctes[cteName] = cteRes.rows;

      rest = rest.slice(closeIdx + 1).trim();
      if (rest.startsWith(',')) {
        rest = rest.slice(1).trim();
      } else {
        break;
      }
    }

    return await executeSelect(rest, start, ctes);
  }

  function findTopLevelKeyword(str, keyword) {
    let depth = 0;
    let inQ = false;
    let qCh = '';
    const upper = str.toUpperCase();
    const kw = keyword.toUpperCase();
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (inQ) {
        if (ch === '\\') i++;
        else if (ch === qCh) inQ = false;
      } else if (ch === "'" || ch === '"') {
        inQ = true;
        qCh = ch;
      } else if (ch === '(') {
        depth++;
      } else if (ch === ')') {
        depth = Math.max(0, depth - 1);
      } else if (depth === 0 && upper.startsWith(kw, i)) {
        const prev = i === 0 ? ' ' : str[i - 1];
        const next = i + kw.length >= str.length ? ' ' : str[i + kw.length];
        if (/\s/.test(prev) && /\s/.test(next)) {
          return i;
        }
      }
    }
    return -1;
  }

  async function executeSelect(sql, start, ctes = {}) {
    const trimmedSql = sql.trim();
    if (!/^SELECT\b/i.test(trimmedSql)) {
      throw new Error(`Invalid SELECT query near: "${trimmedSql.slice(0, 60)}"`);
    }
    const fromIdx = findTopLevelKeyword(trimmedSql, 'FROM');
    if (fromIdx === -1) {
      throw new Error(`Missing FROM clause near: "${trimmedSql.slice(0, 60)}"`);
    }

    const selectRaw = trimmedSql.slice(6, fromIdx).trim();
    const afterFrom = trimmedSql.slice(fromIdx + 4).trim();
    const fromTargetMatch = afterFrom.match(/^([a-zA-Z0-9_]+)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?([\s\S]*)$/i);
    if (!fromTargetMatch) {
      throw new Error(`Invalid FROM target near: "${afterFrom.slice(0, 60)}"`);
    }

    const baseTable = fromTargetMatch[1].trim();
    let baseAlias = fromTargetMatch[2] ? fromTargetMatch[2].trim() : baseTable;
    let tail = fromTargetMatch[3] || '';

    if (/^(WHERE|JOIN|INNER|LEFT|GROUP|ORDER|LIMIT)$/i.test(baseAlias)) {
      tail = ` ${baseAlias}${tail}`;
      baseAlias = baseTable;
    }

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

    const rawBaseRows = await resolveTableOrViewRows(baseTable, ctes);
    let workingRows = rawBaseRows.map((r) => namespaceRow(r, baseAlias));

    for (const j of joins) {
      const rightRows = await resolveTableOrViewRows(j.table, ctes);
      const rightIndex = new Map();

      const rightColPrefixed =
        j.rightCol.startsWith(j.alias + '.') || j.rightCol.startsWith(j.table + '.');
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

    if (whereClause) {
      const pred = buildWherePredicate(whereClause, ctes);
      workingRows = workingRows.filter(pred);
    }

    const specs = parseSelectSpec(selectRaw);
    const hasAggregates = specs.some((s) => s.kind === 'agg_expr');

    let outputRows = [];
    let outputColumns = [];

    if (groupByClause || hasAggregates) {
      const aliasExprMap = new Map();
      specs.forEach((s) => {
        if (s.outputName && s.expr && s.kind === 'scalar') {
          aliasExprMap.set(s.outputName, s.expr);
        }
      });
      const groupExprs = groupByClause
        ? splitTopLevelCommas(groupByClause).map((ge) => aliasExprMap.get(ge) || ge)
        : [];
      const groups = new Map();

      if (groupExprs.length === 0) {
        groups.set('__ALL__', workingRows);
      } else {
        for (const r of workingRows) {
          const gKey = groupExprs
            .map((ge) => String(evalScalarExpr(r, ge, ctes) ?? 'NULL'))
            .join('||');
          if (!groups.has(gKey)) groups.set(gKey, []);
          groups.get(gKey).push(r);
        }
      }

      for (const gRows of groups.values()) {
        const sample = gRows[0] || {};
        const outObj = {};
        for (const spec of specs) {
          if (spec.kind === 'agg_expr') {
            outObj[spec.outputName] = evalAggregateExpression(gRows, spec.expr, ctes);
          } else if (spec.kind === 'wildcard') {
            Object.keys(sample)
              .filter((k) => !k.includes('.'))
              .forEach((k) => {
                outObj[k] = sample[k];
              });
          } else {
            outObj[spec.outputName] = evalScalarExpr(sample, spec.expr, ctes);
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
        const baseSchema = window.OlistDB.getSchema(baseTable);
        outputColumns = outputRows[0]
          ? Object.keys(outputRows[0])
          : baseSchema
            ? baseSchema.columns.map((c) => c.name)
            : [];
      } else {
        outputRows = workingRows.map((r) => {
          const obj = {};
          for (const spec of specs) {
            if (spec.kind === 'wildcard') {
              for (const [k, v] of Object.entries(r)) {
                if (!k.includes('.')) obj[k] = v;
              }
            } else {
              obj[spec.outputName] = evalScalarExpr(r, spec.expr, ctes);
            }
          }
          return obj;
        });
        outputColumns = outputRows[0]
          ? Object.keys(outputRows[0])
          : specs.map((s) => s.outputName);
      }
    }

    if (orderByClause) {
      const orderSpecs = splitTopLevelCommas(orderByClause).map((part) => {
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
