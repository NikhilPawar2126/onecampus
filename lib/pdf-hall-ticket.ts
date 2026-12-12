'use client'

import { jsPDF } from 'jspdf'

export type HallTicketPayload = {
  institution: string
  hallTicketNo: string
  seatNumber: string
  eligible: boolean
  issuedAt: string
  qrToken: string
  qrDataUrl: string
  student: {
    fullName: string
    enrollmentNo: string
    course: string
    semester: number
    department: string
    photoData: string | null
  }
  exam: {
    id: string
    title: string
    academicTerm: string
    semester: number
    startsOn: string
    endsOn: string
  }
  subjects: {
    subjectCode: string
    subjectName: string
    examDate: string
    startTime: string
    endTime: string
    roomNo: string
  }[]
}

export function downloadHallTicketPdf(ticket: HallTicketPayload) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  // Header band
  doc.setFillColor(23, 36, 61)
  doc.rect(0, 0, pageWidth, 88, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('ONECAMPUS', 40, 36)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(ticket.institution.toUpperCase(), 40, 54)
  doc.text(`OFFICIAL EXAMINATION HALL TICKET · ${ticket.exam.academicTerm.toUpperCase()}`, 40, 70)

  // Hall ticket title & number
  doc.setTextColor(23, 36, 61)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text(ticket.exam.title, 40, 122)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(113, 128, 150)
  doc.text(`Hall Ticket No: ${ticket.hallTicketNo}    |    Seat: ${ticket.seatNumber}    |    Status: ${ticket.eligible ? 'ELIGIBLE' : 'HOLD'}`, 40, 140)

  // Student card box
  doc.setDrawColor(228, 234, 242)
  doc.setFillColor(245, 248, 252)
  doc.roundedRect(40, 156, pageWidth - 80, 128, 8, 8, 'FD')

  // Student photo if present
  if (ticket.student.photoData) {
    try {
      const format = ticket.student.photoData.includes('image/png') ? 'PNG' : 'JPEG'
      doc.addImage(ticket.student.photoData, format, 56, 172, 78, 96)
    } catch {
      doc.setDrawColor(200, 210, 224)
      doc.rect(56, 172, 78, 96)
    }
  } else {
    doc.setDrawColor(200, 210, 224)
    doc.rect(56, 172, 78, 96)
    doc.setFontSize(9)
    doc.setTextColor(113, 128, 150)
    doc.text('PHOTO', 79, 224)
  }

  const infoX = 152
  doc.setTextColor(23, 36, 61)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(ticket.student.fullName, infoX, 186)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(`Enrollment ID: ${ticket.student.enrollmentNo}`, infoX, 206)
  doc.text(`Department: ${ticket.student.department}`, infoX, 224)
  doc.text(`Course & Semester: ${ticket.student.course} · Semester ${ticket.student.semester}`, infoX, 242)
  doc.text(`Exam Window: ${ticket.exam.startsOn} to ${ticket.exam.endsOn}`, infoX, 260)

  // Verification QR code on the right
  if (ticket.qrDataUrl) {
    doc.addImage(ticket.qrDataUrl, 'PNG', pageWidth - 148, 168, 92, 92)
    doc.setFontSize(7.5)
    doc.setTextColor(113, 128, 150)
    doc.text('SCAN FOR ATTENDANCE', pageWidth - 146, 272)
  }

  // Subject schedule table
  let y = 316
  doc.setTextColor(23, 36, 61)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('Examination Schedule & Subject Attendance Sheet', 40, y)
  y += 14

  doc.setFillColor(234, 240, 247)
  doc.rect(40, y, pageWidth - 80, 24, 'F')
  doc.setFontSize(9)
  doc.setTextColor(89, 105, 128)
  doc.text('CODE', 50, y + 16)
  doc.text('SUBJECT', 115, y + 16)
  doc.text('DATE', 305, y + 16)
  doc.text('TIME', 385, y + 16)
  doc.text('ROOM', 475, y + 16)
  y += 24

  doc.setFont('helvetica', 'normal')
  doc.setTextColor(23, 36, 61)
  for (const subj of ticket.subjects) {
    doc.setDrawColor(228, 234, 242)
    doc.line(40, y + 26, pageWidth - 40, y + 26)
    doc.text(subj.subjectCode, 50, y + 17)
    doc.text(subj.subjectName.slice(0, 34), 115, y + 17)
    doc.text(subj.examDate, 305, y + 17)
    doc.text(`${subj.startTime}-${subj.endTime}`, 385, y + 17)
    doc.text(subj.roomNo, 475, y + 17)
    y += 28
  }

  // Footer instructions
  y += 26
  doc.setFontSize(9)
  doc.setTextColor(113, 128, 150)
  doc.text('Instructions:', 40, y)
  doc.text('1. Carry this hall ticket and present your OneCampus QR at the examination hall.', 40, y + 16)
  doc.text('2. Exam supervisors will scan the QR above to verify your identity and mark subject attendance.', 40, y + 32)
  doc.text(`3. Verification Token: ${ticket.qrToken}`, 40, y + 48)

  doc.save(`${ticket.hallTicketNo}.pdf`)
}
