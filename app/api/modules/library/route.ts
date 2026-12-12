import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCampusAccess, getLinkedStudent, isAdminRole } from '@/lib/campus-access'
import { db, pool } from '@/lib/db'
import { libraryBooks, libraryIssues, students } from '@/lib/db/schema'

function canManageLibrary(role: string) {
  return isAdminRole(role) || role === 'LIBRARIAN'
}

export async function GET() {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const books = await db
    .select()
    .from(libraryBooks)
    .where(eq(libraryBooks.institutionId, access.institutionId))
    .orderBy(libraryBooks.title)

  if (canManageLibrary(access.role)) {
    const issues = await db
      .select({
        id: libraryIssues.id,
        bookId: libraryIssues.bookId,
        bookTitle: libraryBooks.title,
        isbn: libraryBooks.isbn,
        studentName: students.fullName,
        enrollmentNo: students.enrollmentNo,
        issuedAt: libraryIssues.issuedAt,
        dueAt: libraryIssues.dueAt,
        returnedAt: libraryIssues.returnedAt,
        status: libraryIssues.status,
      })
      .from(libraryIssues)
      .innerJoin(libraryBooks, eq(libraryIssues.bookId, libraryBooks.id))
      .innerJoin(students, eq(libraryIssues.studentId, students.id))
      .where(eq(libraryIssues.institutionId, access.institutionId))
      .orderBy(desc(libraryIssues.issuedAt))
      .limit(100)

    return NextResponse.json({ books, issues })
  }

  if (access.role === 'STUDENT') {
    const student = await getLinkedStudent(access.userId, access.institutionId)
    if (!student) return NextResponse.json({ books, issues: [] })

    const myIssues = await db
      .select({
        id: libraryIssues.id,
        bookId: libraryIssues.bookId,
        bookTitle: libraryBooks.title,
        isbn: libraryBooks.isbn,
        issuedAt: libraryIssues.issuedAt,
        dueAt: libraryIssues.dueAt,
        returnedAt: libraryIssues.returnedAt,
        status: libraryIssues.status,
      })
      .from(libraryIssues)
      .innerJoin(libraryBooks, eq(libraryIssues.bookId, libraryBooks.id))
      .where(
        and(eq(libraryIssues.institutionId, access.institutionId), eq(libraryIssues.studentId, student.id)),
      )
      .orderBy(desc(libraryIssues.issuedAt))
      .limit(50)

    return NextResponse.json({ books, issues: myIssues })
  }

  return NextResponse.json({ books, issues: [] })
}

export async function POST(request: Request) {
  const access = await getCampusAccess()
  if (!access) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  if (!canManageLibrary(access.role)) {
    return NextResponse.json({ error: 'Librarian or administrator access required.' }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    const parsed = await request.json()
    if (!parsed || typeof parsed !== 'object') return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
    body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const action = typeof body.action === 'string' ? body.action : ''

  if (action === 'ADD_BOOK') {
    const isbn = typeof body.isbn === 'string' ? body.isbn.trim() : ''
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const author = typeof body.author === 'string' ? body.author.trim() : ''
    const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'General'
    const totalCopies = Number(body.totalCopies ?? 1)

    if (!isbn || title.length < 2 || author.length < 2 || !Number.isInteger(totalCopies) || totalCopies < 1) {
      return NextResponse.json({ error: 'Provide ISBN, title, author, and copy count.' }, { status: 400 })
    }

    try {
      const [book] = await db
        .insert(libraryBooks)
        .values({
          institutionId: access.institutionId,
          isbn,
          title,
          author,
          category,
          totalCopies,
          availableCopies: totalCopies,
        })
        .returning()
      return NextResponse.json({ book }, { status: 201 })
    } catch {
      return NextResponse.json({ error: 'A book with that ISBN already exists.' }, { status: 409 })
    }
  }

  if (action === 'ISSUE_BOOK') {
    const bookId = typeof body.bookId === 'string' ? body.bookId : ''
    const enrollmentNo = typeof body.enrollmentNo === 'string' ? body.enrollmentNo.trim().toUpperCase() : ''
    const loanDays = Math.min(Math.max(Number(body.loanDays ?? 14), 1), 60)

    if (!/^[0-9a-f-]{36}$/i.test(bookId) || !enrollmentNo) {
      return NextResponse.json({ error: 'Select a book and student enrollment ID.' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const studentRes = await client.query(
        `SELECT id, status FROM students WHERE institution_id = $1 AND upper(enrollment_no) = $2 LIMIT 1`,
        [access.institutionId, enrollmentNo],
      )
      if (!studentRes.rowCount || studentRes.rows[0].status !== 'ACTIVE') {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Active student not found.' }, { status: 404 })
      }
      const studentId = studentRes.rows[0].id as string

      const permRes = await client.query(
        `SELECT 1 FROM student_permissions p
         JOIN services sv ON sv.id = p.service_id
         WHERE p.student_id = $1 AND sv.institution_id = $2 AND sv.name = 'Library'
           AND p.status = 'ACTIVE' AND (p.valid_until IS NULL OR p.valid_until > now())`,
        [studentId, access.institutionId],
      )
      if (!permRes.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Student does not have active Library permission.' }, { status: 403 })
      }

      const bookRes = await client.query(
        `SELECT id, available_copies FROM library_books WHERE id = $1 AND institution_id = $2 FOR UPDATE`,
        [bookId, access.institutionId],
      )
      if (!bookRes.rowCount || bookRes.rows[0].available_copies < 1) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'No available copies left for this book.' }, { status: 409 })
      }

      const dueAt = new Date(Date.now() + loanDays * 24 * 60 * 60 * 1000)
      const issued = await client.query(
        `INSERT INTO library_issues (institution_id, book_id, student_id, issued_by_user_id, due_at, status)
         VALUES ($1,$2,$3,$4,$5,'ISSUED') RETURNING id`,
        [access.institutionId, bookId, studentId, access.userId, dueAt],
      )
      await client.query(
        `UPDATE library_books SET available_copies = available_copies - 1 WHERE id = $1`,
        [bookId],
      )

      await client.query('COMMIT')
      return NextResponse.json({ issueId: issued.rows[0].id, dueAt: dueAt.toISOString() }, { status: 201 })
    } catch {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Book issue failed.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  if (action === 'RETURN_BOOK') {
    const issueId = typeof body.issueId === 'string' ? body.issueId : ''
    if (!/^[0-9a-f-]{36}$/i.test(issueId)) {
      return NextResponse.json({ error: 'Invalid issue ID.' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const updated = await client.query(
        `UPDATE library_issues
         SET status = 'RETURNED', returned_at = now()
         WHERE id = $1 AND institution_id = $2 AND status = 'ISSUED'
         RETURNING book_id`,
        [issueId, access.institutionId],
      )
      if (!updated.rowCount) {
        await client.query('ROLLBACK')
        return NextResponse.json({ error: 'Active book issue not found.' }, { status: 404 })
      }
      await client.query(
        `UPDATE library_books SET available_copies = LEAST(total_copies, available_copies + 1) WHERE id = $1`,
        [updated.rows[0].book_id],
      )
      await client.query('COMMIT')
      return NextResponse.json({ ok: true })
    } catch {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Book return failed.' }, { status: 500 })
    } finally {
      client.release()
    }
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
