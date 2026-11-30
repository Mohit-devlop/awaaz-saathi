import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { dbRepo } from "@/lib/db/database";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const transactions = await dbRepo.listTransactions(user.id);
  return NextResponse.json({ transactions });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      type?: "sale" | "expense" | "order";
      amount?: number;
      item?: string;
      customerName?: string;
      notes?: string;
      confirmedByUser?: boolean;
      messageId?: string;
    };

    if (!body.confirmedByUser) {
      return NextResponse.json(
        { error: "Explicit user confirmation is required before saving financial records." },
        { status: 400 }
      );
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Please enter a valid positive amount in rupees." },
        { status: 400 }
      );
    }

    const item = body.item?.trim() || "";
    if (!item) {
      return NextResponse.json(
        { error: "Please specify an item or description." },
        { status: 400 }
      );
    }

    const txType = body.type ?? "sale";
    if (txType !== "sale" && txType !== "expense" && txType !== "order") {
      return NextResponse.json(
        { error: "Invalid transaction type." },
        { status: 400 }
      );
    }

    const created = await dbRepo.createTransaction(user.id, {
      type: txType,
      amount,
      item,
      customerName: body.customerName,
      notes: body.notes,
      confirmedByUser: true,
    });

    if (body.messageId) {
      await dbRepo.markMessageActionConfirmed(user.id, body.messageId);
    }

    return NextResponse.json({ transaction: created }, { status: 201 });
  } catch (err) {
    console.error("Transaction POST error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save transaction." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const body = (await req.json()) as {
    id?: string;
    status?: "completed" | "pending" | "cancelled";
  };
  if (
    !body.id ||
    (body.status !== "completed" &&
      body.status !== "pending" &&
      body.status !== "cancelled")
  ) {
    return NextResponse.json(
      { error: "Valid id and status are required." },
      { status: 400 }
    );
  }

  await dbRepo.updateTransactionStatus(user.id, body.id, body.status);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Transaction id required." }, { status: 400 });
  }

  await dbRepo.deleteTransaction(user.id, id);
  return NextResponse.json({ ok: true });
}
